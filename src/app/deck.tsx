import * as MediaLibrary from 'expo-media-library';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import FrameAnalyzer from '../../modules/frame-analyzer';
import { Button } from '../components/Button';
import { deck, recordSwipe, undoSwipe, type DeckCard } from '../db/db';
import { cardUri } from '../features/deck/cardUri';
import { cancelPendingDigest } from '../features/notify/notify';
import { BackCard, SwipeCard, type SwipeDirection } from '../features/deck/SwipeCard';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

const now = () => Date.now();

/** Everything reviewed (across all videos, not just this one): tonight's digest has nothing left to say. */
async function cancelDigestIfAllReviewed() {
  if (!(await deck()).length) await cancelPendingDigest();
}

type SavePermission = 'granted' | 'denied' | 'blocked';

/**
 * iOS always needs add-only photo access. Android 10+ inserts the app's own files freely;
 * Android 7–9 needs WRITE_EXTERNAL_STORAGE (requested through the write-only path).
 */
async function ensureSavePermission(): Promise<SavePermission> {
  const needsGrant = Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) < 29);
  if (!needsGrant) return 'granted';
  let response = await MediaLibrary.getPermissionsAsync(true);
  if (!response.granted && response.canAskAgain) response = await MediaLibrary.requestPermissionsAsync(true);
  if (response.granted) return 'granted';
  return response.canAskAgain ? 'denied' : 'blocked';
}

/** Centre the card crop on the scored face so landscape frames do not cut it off. */
function faceFocus(card: DeckCard): { left: string; top: string } | undefined {
  try {
    const face = JSON.parse(card.features_json).face;
    const x = Math.min(1, Math.max(0, face.x + face.w / 2));
    const y = Math.min(1, Math.max(0, face.y + face.h / 2));
    return { left: `${Math.round(x * 100)}%`, top: `${Math.round(y * 100)}%` };
  } catch {
    return undefined;
  }
}

export default function Deck() {
  const { assetId } = useLocalSearchParams<{ assetId?: string }>();
  const { width, height } = useWindowDimensions();
  const [cards, setCards] = useState<DeckCard[] | null>(null);
  const [lastSkipped, setLastSkipped] = useState<DeckCard | null>(null);
  const [toast, setToast] = useState<{ text: string; settings?: boolean } | null>(null);
  const shownAt = useRef(0);
  const position = useRef(0);
  /** Cards already being handled; a late gesture callback must not handle them twice. */
  const handled = useRef(new Set<number>());

  useEffect(() => {
    deck(assetId).then((rows) => {
      setCards(rows);
      shownAt.current = now();
    });
  }, [assetId]);

  const cardWidth = width - spacing.lg * 2;
  const cardHeight = Math.min(cardWidth * 1.4, height * 0.62);

  const showToast = useCallback((text: string, settings = false) => {
    setToast({ text, settings });
    if (!settings) setTimeout(() => setToast(null), 1800);
  }, []);

  const onSwipe = useCallback(
    async (direction: SwipeDirection) => {
      const current = cards?.[0];
      if (!current || handled.current.has(current.id)) return;
      handled.current.add(current.id);
      setCards((list) => list?.filter((c) => c.id !== current.id) ?? list);
      const dwell = now() - shownAt.current;
      shownAt.current = now();
      const deckPosition = position.current++;

      if (direction === 'left') {
        await recordSwipe(current.id, 'left', deckPosition, dwell, null);
        setLastSkipped(current);
        await cancelDigestIfAllReviewed();
        return;
      }
      setLastSkipped(null);

      // A keep only counts once the photo is really in the gallery; otherwise the card comes back.
      const restore = () => {
        handled.current.delete(current.id);
        position.current--;
        setCards((list) => [current, ...(list ?? [])]);
      };
      const permission = await ensureSavePermission();
      if (permission !== 'granted') {
        restore();
        showToast(t('deck.permissionDenied'), permission === 'blocked');
        return;
      }
      try {
        const saved = await FrameAnalyzer.exportFrame(current.asset_id, current.time_ms);
        await recordSwipe(current.id, 'right', deckPosition, dwell, saved);
        showToast(t('deck.savedToast'));
        await cancelDigestIfAllReviewed();
      } catch (error) {
        console.warn('save failed', error);
        restore();
        showToast(t('deck.saveError'));
      }
    },
    [cards, showToast],
  );

  async function undo() {
    if (!lastSkipped) return;
    await undoSwipe(lastSkipped.id);
    handled.current.delete(lastSkipped.id);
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
        {next && (
          <BackCard key={`b${next.id}`} uri={cardUri(next.card_path)} focus={faceFocus(next)} width={cardWidth} height={cardHeight} />
        )}
        {top && (
          <SwipeCard
            key={top.id}
            uri={cardUri(top.card_path)}
            focus={faceFocus(top)}
            width={cardWidth}
            height={cardHeight}
            onSwipe={onSwipe}
          />
        )}
      </View>
      {toast && (
        <Pressable disabled={!toast.settings} onPress={() => Linking.openSettings()} style={styles.toast}>
          <Text style={[styles.toastText, toast.settings && styles.toastWarning]}>{toast.text}</Text>
          {toast.settings && <Text style={styles.toastLink}>{t('deck.openSettings')}</Text>}
        </Pressable>
      )}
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
  toast: { alignSelf: 'center', alignItems: 'center', paddingHorizontal: spacing.md },
  toastText: { color: colors.keep, fontWeight: '600', textAlign: 'center' },
  toastWarning: { color: colors.skip },
  toastLink: { color: colors.primary, fontWeight: '600', marginTop: spacing.xs },
  buttons: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  button: { flex: 1 },
});
