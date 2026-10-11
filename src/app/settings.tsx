import * as MediaLibrary from 'expo-media-library';
import { Link, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { registerBackgroundScan, unregisterBackgroundScan } from '../features/analysis/background';
import { catchUp } from '../features/analysis/catchUp';
import { videoAccess, type Access } from '../features/library/library';
import { disableNotifications, enableNotifications, notificationsEnabled } from '../features/notify/notify';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

const ACCESS_LABEL: Record<Access, string> = {
  all: 'settings.accessAll',
  limited: 'settings.accessLimited',
  none: 'settings.accessNone',
};

export default function Settings() {
  const [notify, setNotify] = useState(notificationsEnabled());
  const [access, setAccess] = useState<Access | null>(null);

  useFocusEffect(
    useCallback(() => {
      videoAccess().then(setAccess);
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
  privacy: { color: colors.muted, textAlign: 'center', marginTop: spacing.lg },
});
