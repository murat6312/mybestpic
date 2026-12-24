import * as MediaLibrary from 'expo-media-library';
import { Link, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { registerBackgroundScan, unregisterBackgroundScan } from '../features/analysis/background';
import { catchUp } from '../features/analysis/catchUp';
import { useProgress } from '../features/analysis/progressStore';
import { videoAccess, type Access } from '../features/library/library';
import { cancelPendingDigest, disableNotifications, enableNotifications, notificationsEnabled } from '../features/notify/notify';
import { clearAnalysisData, storageUsed } from '../features/storage/cleanup';
import { i18n, t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

const ACCESS_LABEL: Record<Access, string> = {
  all: 'settings.accessAll',
  limited: 'settings.accessLimited',
  none: 'settings.accessNone',
};

export default function Settings() {
  const [notify, setNotify] = useState(notificationsEnabled());
  const [access, setAccess] = useState<Access | null>(null);
  const [usedBytes, setUsedBytes] = useState<number | null>(null);
  const analysing = useProgress((state) => state.running);

  useFocusEffect(
    useCallback(() => {
      videoAccess().then(setAccess);
      storageUsed().then(setUsedBytes);
    }, []),
  );

  async function toggleNotify(value: boolean) {
    if (value) {
      const granted = await enableNotifications();
      setNotify(granted);
      if (granted) await registerBackgroundScan();
    } else {
      await disableNotifications();
      setNotify(false);
      await unregisterBackgroundScan();
    }
  }

  async function changeAccess() {
    if (access === 'limited') await MediaLibrary.presentPermissionsPicker(['video']);
    else if (access === 'none') await Linking.openSettings();
    setAccess(await videoAccess());
    await catchUp();
  }

  function confirmClear() {
    Alert.alert(t('settings.clearConfirmTitle'), t('settings.clearConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.clearConfirm'),
        style: 'destructive',
        onPress: async () => {
          await clearAnalysisData();
          await cancelPendingDigest();
          setUsedBytes(await storageUsed());
        },
      },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: t('settings.title') }} />
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>{t('settings.notifications')}</Text>
            <Text style={styles.hint}>{t('settings.notificationsHint')}</Text>
          </View>
          <Switch value={notify} onValueChange={toggleNotify} />
        </View>
      </View>
      <Pressable style={styles.card} onPress={changeAccess} disabled={access === 'all'}>
        <Text style={styles.label}>{t('settings.access')}</Text>
        <Text style={styles.hint}>{access ? t(ACCESS_LABEL[access]) : '…'}</Text>
      </Pressable>
      <Link href="/saved" style={[styles.card, styles.label]}>
        {t('saved.title')}
      </Link>
      <Pressable style={styles.card} onPress={confirmClear} disabled={analysing} accessibilityRole="button">
        <Text style={[styles.label, styles.danger, analysing && styles.dimmed]}>{t('settings.clear')}</Text>
        <Text style={styles.hint}>{t('settings.clearHint')}</Text>
        {usedBytes != null && (
          <Text style={styles.hint}>
            {t('settings.storage', {
              size: (usedBytes / 1e6).toLocaleString(i18n.locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
            })}
          </Text>
        )}
      </Pressable>
      <Text style={styles.privacy}>{t('settings.privacy')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: spacing.md, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
  hint: { color: colors.muted },
  danger: { color: colors.skip },
  dimmed: { opacity: 0.5 },
  privacy: { color: colors.muted, textAlign: 'center', marginTop: spacing.lg },
});
