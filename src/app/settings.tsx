import * as MediaLibrary from 'expo-media-library';
import { Link, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { registerBackgroundScan, unregisterBackgroundScan } from '../features/analysis/background';
import { catchUp } from '../features/analysis/catchUp';
import { useProgress } from '../features/analysis/progressStore';
import { videoAccess, type Access } from '../features/library/library';
import { privacyPolicyUrl } from '../features/legal/links';
import {
  cancelPendingDigest,
  disableNotifications,
  notificationsAllowed,
  notificationsEnabled,
  switchNotificationsOn,
} from '../features/notify/notify';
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
  /** The app switch is on but the phone's settings block notifications. */
  const [offInPhone, setOffInPhone] = useState(false);
  const [access, setAccess] = useState<Access | null>(null);
  const [usedBytes, setUsedBytes] = useState<number | null>(null);
  const analysing = useProgress((state) => state.running);
  const policyUrl = privacyPolicyUrl(i18n.locale);

  const refreshNotify = useCallback(async () => {
    const allowed = await notificationsAllowed();
    setNotify(allowed);
    setOffInPhone(notificationsEnabled() && !allowed);
  }, []);

  useFocusEffect(
    useCallback(() => {
      videoAccess().then(setAccess);
      storageUsed().then(setUsedBytes);
      refreshNotify();
      // Coming back from the phone's settings: show what was changed there.
      const appState = AppState.addEventListener('change', (state) => {
        if (state !== 'active') return;
        refreshNotify();
        videoAccess().then(setAccess);
      });
      return () => appState.remove();
    }, [refreshNotify]),
  );

  async function toggleNotify(value: boolean) {
    if (value) {
      const result = await switchNotificationsOn();
      setNotify(result === 'granted');
      setOffInPhone(result === 'blocked');
      // The scan checks the permission each time, so it can be registered before the phone allows notifications.
      if (result !== 'denied') await registerBackgroundScan();
      if (result === 'blocked') await Linking.openSettings();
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
            <Text style={styles.hint}>{t(offInPhone ? 'settings.notificationsOffInPhone' : 'settings.notificationsHint')}</Text>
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
      {policyUrl && (
        <Pressable style={styles.card} onPress={() => Linking.openURL(policyUrl)} accessibilityRole="link">
          <Text style={styles.label}>{t('settings.privacyPolicy')}</Text>
        </Pressable>
      )}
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
