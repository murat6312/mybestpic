import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { Link, Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { deck, listVideos, retryVideo, type VideoRow } from '../db/db';
import { catchUp } from '../features/analysis/catchUp';
import { useProgress } from '../features/analysis/progressStore';
import { cardUri } from '../features/deck/cardUri';
import { processQueue } from '../features/analysis/queue';
import { pickVideos, scanLibrary, videoAccess, type Access } from '../features/library/library';
import { isOnboarded } from '../features/settings/settings';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

type Row = VideoRow & { cover: string | null };

export default function Home() {
  const progress = useProgress();
  const [access, setAccess] = useState<Access | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [waiting, setWaiting] = useState<number | null>(null);
  /** The picker is open or its copies are being stored; a second picker cannot open meanwhile. */
  const [picking, setPicking] = useState(false);
  const [pickFailed, setPickFailed] = useState(false);

  const reload = useCallback(async () => {
    setAccess(await videoAccess());
    const cards = await deck();
    setWaiting(cards.length);
    const covers = new Map<string, string>();
    for (const c of cards) if (!covers.has(c.asset_id)) covers.set(c.asset_id, c.card_path);
    const videos = await listVideos();
    setRows(videos.map((v) => ({ ...v, cover: covers.get(v.asset_id) ?? null })));
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      // Reload after each video finishes analysing while this screen is visible.
      return useProgress.subscribe((state, prev) => {
        if (state.revision !== prev.revision) reload();
      });
    }, [reload]),
  );

  if (!isOnboarded()) return <Redirect href="/onboarding" />;
  /** Nothing to review: say why and what to do next. */
  const emptyState = progress.running || picking ? 'searching' : rows.length ? 'noneWaiting' : 'noVideos';

  async function findNew() {
    await scanLibrary({ access: access ?? 'all' });
    // Videos that are not analysed (too short or too long) appear too.
    await reload();
    await processQueue();
  }

  /** Newly allowed videos are analysed right away. */
  async function allowMore() {
    await MediaLibrary.presentPermissionsPicker(['video']);
    await reload();
    await catchUp();
  }

  async function retry(assetId: string) {
    await retryVideo(assetId);
    await reload();
    await processQueue();
  }

  async function pick() {
    setPicking(true);
    setPickFailed(false);
    try {
      await pickVideos().catch((error: unknown) => {
        console.warn('pick failed', error);
        setPickFailed(true);
      });
      await reload();
      // Also analyses videos stored before a failure.
      await processQueue();
    } finally {
      // Kept until the analysis is over, so the screen never shows the pick as done before it starts.
      setPicking(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: t('home.title'),
          headerRight: () => (
            <Link href="/settings" style={styles.headerLink} accessibilityLabel={t('settings.title')}>
              ⚙
            </Link>
          ),
        }}
      />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.asset_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            {access === 'limited' && (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>{t('home.limited')}</Text>
                <Pressable onPress={allowMore}>
                  <Text style={styles.link}>{t('home.expandAccess')}</Text>
                </Pressable>
              </View>
            )}
            {waiting != null && (
              <View style={styles.hero}>
                {waiting ? (
                  <>
                    <Text style={styles.heroCount}>{t('home.readyCount', { count: waiting })}</Text>
                    <Button title={t('home.openDeck')} onPress={() => router.push('/deck')} />
                  </>
                ) : (
                  <>
                    <Text style={styles.heroCount}>{t(`home.emptyState.${emptyState}.title`)}</Text>
                    <Text style={styles.heroBody}>{t(`home.emptyState.${emptyState}.body`)}</Text>
                  </>
                )}
              </View>
            )}
            {picking && !progress.running && <Text style={styles.progress}>{t('home.preparing')}</Text>}
            {pickFailed && <Text style={styles.error}>{t('home.pickFailed')}</Text>}
            {progress.running && (
              <Text style={styles.progress}>
                {t('home.analyzing', { done: progress.videoIndex, total: progress.videoTotal })}
                {progress.framesTotal ? ` · ${progress.framesDone}/${progress.framesTotal}` : ''}
              </Text>
            )}
            <View style={styles.actions}>
              {access !== 'none' && (
                <View style={styles.action}>
                  <Button title={t('home.scanNew')} variant="secondary" onPress={findNew} disabled={progress.running} />
                </View>
              )}
              <View style={styles.action}>
                <Button title={t('home.pick')} variant="secondary" onPress={pick} disabled={progress.running || picking} />
              </View>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            disabled={!item.pending}
            onPress={() => router.push({ pathname: '/deck', params: { assetId: item.asset_id } })}
          >
            {item.cover ? (
              <Image source={{ uri: cardUri(item.cover) }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]} />
            )}
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{new Date(item.created_at).toLocaleString()}</Text>
              <Text style={styles.rowSub}>{statusText(item)}</Text>
              {item.status === 'failed' && !isPickedCopy(item.asset_id) && (
                <Pressable onPress={() => retry(item.asset_id)} disabled={progress.running} hitSlop={8}>
                  <Text style={[styles.link, progress.running && styles.dimmed]}>{t('home.retry')}</Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

/** The picker's copy of a video is deleted after a failure; the user picks the video again instead. */
const isPickedCopy = (assetId: string) => assetId.startsWith('file:');

function statusText(video: VideoRow): string {
  switch (video.status) {
    case 'done':
      return video.candidates ? t('home.frames', { count: video.pending }) : t('home.noFaces');
    case 'failed':
      return t(isPickedCopy(video.asset_id) ? 'home.status.failedPicked' : 'home.status.failed');
    default:
      return t(`home.status.${video.status}`);
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.md, gap: spacing.sm },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  headerLink: { fontSize: 22, paddingHorizontal: spacing.sm, color: colors.text },
  banner: { backgroundColor: colors.banner, padding: spacing.md, borderRadius: 12, gap: spacing.xs },
  bannerText: { color: colors.text },
  link: { color: colors.primary, fontWeight: '600' },
  hero: { backgroundColor: colors.surface, padding: spacing.lg, borderRadius: 18, gap: spacing.md },
  heroCount: { fontSize: 22, fontWeight: '700', color: colors.text },
  heroBody: { color: colors.muted, fontSize: 16 },
  progress: { color: colors.muted },
  error: { color: colors.skip },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
  row: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 14, padding: spacing.sm, gap: spacing.md, alignItems: 'center' },
  thumb: { width: 56, height: 72, borderRadius: 8 },
  thumbEmpty: { backgroundColor: colors.border },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontWeight: '600' },
  rowSub: { color: colors.muted },
  dimmed: { opacity: 0.5 },
});
