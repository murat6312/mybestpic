import * as MediaLibrary from 'expo-media-library';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import FrameAnalyzer from '../../modules/frame-analyzer';
import { Button } from '../components/Button';
import { deck, recordSwipe, undoSwipe, type DeckCard } from '../db/db';
import { BackCard, SwipeCard, type SwipeDirection } from '../features/deck/SwipeCard';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

const now = () => Date.now();

/** iOS needs add-only photo permission before saving; Android 10+ inserts its own files freely. */
async function ensureSavePermission(): Promise<boolean> {
  if (Platform.OS !== 'ios') return true;
  const current = await MediaLibrary.getPermissionsAsync(true);
  return current.granted || (await MediaLibrary.requestPermissionsAsync(true)).granted;
}

export default function Deck() {
  const { assetId } = useLocalSearchParams<{ assetId?: string }>();
  const { width, height } = useWindowDimensions();
  const [cards, setCards] = useState<DeckCard[] | null>(null);
  const [lastSkipped, setLastSkipped] = useState<DeckCard | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const shownAt = useRef(0);
  const position = useRef(0);

  useEffect(() => {
    deck(assetId).then((rows) => {
      setCards(rows);
      shownAt.current = now();
    });
  }, [assetId]);

  const cardWidth = width - spacing.lg * 2;
  const cardHeight = Math.min(cardWidth * 1.4, height * 0.62);

  const onSwipe = useCallback(
    async (direction: SwipeDirection) => {
      const current = cards?.[0];
      if (!current) return;
      setCards((list) => (list ? list.slice(1) : list));
      const dwell = now() - shownAt.current;
      shownAt.current = now();
      const deckPosition = position.current++;
      if (direction === 'left') {
        await recordSwipe(current.id, 'left', deckPosition, dwell, null);
        setLastSkipped(current);
        return;
      }
      setLastSkipped(null);
      let saved: string | null = null;
      try {
        if (await ensureSavePermission()) {
          saved = await FrameAnalyzer.exportFrame(current.asset_id, current.time_ms);
          setToast(t('deck.savedToast'));
        }
      } catch (error) {
        console.warn('save failed', error);
        setToast(t('deck.saveError'));
      }
      await recordSwipe(current.id, 'right', deckPosition, dwell, saved);
      setTimeout(() => setToast(null), 1800);
    },
    [cards],
  );

  async function undo() {
    if (!lastSkipped) return;
    await undoSwipe(lastSkipped.id);
    setCards((list) => [lastSkipped, ...(list ?? [])]);
    setLastSkipped(null);
  }

  const [top, next] = cards ?? [];
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('deck.title') }} />
      <View style={[styles.stack, { height: cardHeight + spacing.lg }]}>
        {cards && !top && (
          <View style={styles.done}>
            <Text style={styles.doneTitle}>{t('deck.done')}</Text>
            <Text style={styles.doneBody}>{t('deck.doneBody')}</Text>
          </View>
        )}
        {next && <BackCard key={`b${next.id}`} uri={next.card_path} width={cardWidth} height={cardHeight} />}
        {top && <SwipeCard key={top.id} uri={top.card_path} width={cardWidth} height={cardHeight} onSwipe={onSwipe} />}
      </View>
      {toast && <Text style={styles.toast}>{toast}</Text>}
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title={`✕  ${t('deck.hintLeft')}`} variant="secondary" onPress={() => onSwipe('left')} disabled={!top} />
        </View>
        <View style={styles.button}>
          <Button title={`↺  ${t('deck.undo')}`} variant="secondary" onPress={undo} disabled={!lastSkipped} />
        </View>
        <View style={styles.button}>
          <Button title={`✓  ${t('deck.hintRight')}`} onPress={() => onSwipe('right')} disabled={!top} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, justifyContent: 'space-between' },
  stack: { alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  done: { alignItems: 'center', padding: spacing.lg, gap: spacing.sm },
  doneTitle: { fontSize: 24, fontWeight: '800', color: colors.text },
  doneBody: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  toast: { alignSelf: 'center', color: colors.keep, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  button: { flex: 1 },
});
