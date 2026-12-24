import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, FlatList, Image as RNImage, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import FrameAnalyzer from '../../modules/frame-analyzer';
import { analyzeVideo, type VideoAnalysis } from '../features/analysis/analyzeVideo';
import { cardUri } from '../features/deck/cardUri';

const now = () => Date.now();

type VideoRow = { id: string; filename: string | null; duration: number | null };
type Card = { timeMs: number; score: number; uri: string };

/** Developer screen to verify the native pipeline on a device; not reachable in release builds. */
export default function DevScreen() {
  if (!__DEV__) return <Redirect href="/" />;
  return <DevTools />;
}

function DevTools() {
  const [permission, requestPermission] = MediaLibrary.usePermissions({ granularPermissions: ['video'] });
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error('Deliberate render error from the developer screen');

  const append = (line: string) => {
    console.log(`[dev] ${line}`);
    setLog((l) => [line, ...l].slice(0, 30));
  };

  useEffect(() => {
    const sub = FrameAnalyzer.addListener('onProgress', (e) => setProgress(`${e.done}/${e.total}`));
    return () => sub.remove();
  }, []);

  async function loadVideos() {
    const rows = await new MediaLibrary.Query()
      .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.VIDEO)
      .orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false })
      .limit(30)
      .exeForMetadata();
    setVideos(rows.map((r) => ({ id: r.id, filename: r.filename, duration: r.duration })));
    append(`found ${rows.length} videos`);
  }

  async function run(id: string) {
    setSelected(id);
    setAnalysis(null);
    setCards([]);
    try {
      const info = await FrameAnalyzer.getVideoInfo(id);
      append(`info ${info.width}x${info.height} ${Math.round(info.durationMs)}ms keyframes=${info.keyframeTimesMs.length} [${info.keyframeTimesMs.slice(0, 8).join(',')}]`);
      const probe = await FrameAnalyzer.analyzeFrames(id, info.keyframeTimesMs.slice(0, 5), { exact: false, maxSide: 960 });
      append(`probe frames=${probe.length} sizes=${probe.map((f) => `${f.width}x${f.height}/${f.faces.length}`).join(' ')}`);
      const probeCard = cardUri(await FrameAnalyzer.renderCard(id, Math.min(1000, info.durationMs / 2), 600));
      RNImage.getSize(probeCard, (w, h) => append(`card ${w}x${h} (video ${info.width}x${info.height})`));
      const times = [500, 1000, 1500, 2000, 3000, 4000];
      const t0 = now();
      const exact = await FrameAnalyzer.analyzeFrames(id, times, { exact: true, maxSide: 960 });
      append(`exact ${exact.length}/${times.length} got=[${exact.map((f) => Math.round(f.timeMs)).join(',')}] in ${now() - t0}ms`);
      const result = await analyzeVideo(id);
      setAnalysis(result);
      append(`analysed ${result.framesAnalysed} frames in ${result.elapsedMs} ms, best ${result.best.length}`);
      const rendered: Card[] = [];
      for (const s of result.best) {
        rendered.push({ timeMs: s.frame.timeMs, score: s.score, uri: cardUri(await FrameAnalyzer.renderCard(id, Math.ceil(s.frame.timeMs), 1080)) });
      }
      setCards(rendered);
    } catch (e) {
      append(`error: ${String(e)}`);
    }
  }

  async function save(card: Card) {
    if (!selected) return;
    try {
      const uri = await FrameAnalyzer.exportFrame(selected, card.timeMs);
      append(`saved ${uri}`);
    } catch (e) {
      append(`save error: ${String(e)}`);
    }
  }

  if (!permission?.granted) {
    return (
      <View style={styles.center}>
        <Text>Video access is needed.</Text>
        <Button title="Grant access" onPress={requestPermission} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Button title="Load videos" onPress={loadVideos} />
      <Button title="Throw a render error" onPress={() => setBroken(true)} />
      {videos.map((v) => (
        <Pressable key={v.id} onPress={() => run(v.id)} style={styles.row}>
          <Text>{v.filename ?? v.id} ({Math.round((v.duration ?? 0) / 1000)}s)</Text>
        </Pressable>
      ))}
      <Text>Progress: {progress}</Text>
      {analysis && <Text>Duration {Math.round(analysis.durationMs)} ms</Text>}
      <FlatList
        horizontal
        data={cards}
        keyExtractor={(c) => String(c.timeMs)}
        renderItem={({ item }) => (
          <Pressable onPress={() => save(item)} style={styles.card}>
            <Image source={{ uri: item.uri }} style={styles.image} contentFit="cover" />
            <Text>{(item.timeMs / 1000).toFixed(2)}s · {item.score.toFixed(3)}</Text>
          </Pressable>
        )}
      />
      {log.map((line, i) => (
        <Text key={i} style={styles.log}>{line}</Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  row: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  card: { marginRight: 8, width: 180 },
  image: { width: 180, height: 240, backgroundColor: '#ddd' },
  log: { fontSize: 11, fontFamily: 'monospace' },
});
