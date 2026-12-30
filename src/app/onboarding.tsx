import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/Button';
import { registerBackgroundScan } from '../features/analysis/background';
import { catchUp } from '../features/analysis/catchUp';
import { videoAccess } from '../features/library/library';
import { switchNotificationsOn } from '../features/notify/notify';
import { setOnboarded } from '../features/settings/settings';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

export default function Onboarding() {
  const [step, setStep] = useState<'intro' | 'notify'>('intro');

  function finish() {
    setOnboarded();
    router.replace('/');
    catchUp();
  }

  async function allowVideos() {
    const access = await videoAccess(true);
    if (access === 'all') setStep('notify');
    else finish();
  }

  async function allowNotifications() {
    const result = await switchNotificationsOn();
    if (result !== 'denied') await registerBackgroundScan();
    finish();
    // Only the phone's settings can allow them now; the choice is kept and Settings shows the state.
    if (result === 'blocked') await Linking.openSettings();
  }

  return (
    <SafeAreaView style={styles.screen}>
      {step === 'intro' ? (
        <View style={styles.content}>
          <Text style={styles.title}>{t('onboarding.title')}</Text>
          <Text style={styles.body}>{t('onboarding.body')}</Text>
          <Text style={styles.privacy}>{t('onboarding.privacy')}</Text>
          <View style={styles.actions}>
            <Button title={t('onboarding.allowVideos')} onPress={allowVideos} />
            <Button title={t('onboarding.pickInstead')} variant="secondary" onPress={finish} />
          </View>
        </View>
      ) : (
        <View style={styles.content}>
          <Text style={styles.title}>{t('onboarding.notifyTitle')}</Text>
          <Text style={styles.body}>{t('onboarding.notifyBody')}</Text>
          <View style={styles.actions}>
            <Button title={t('onboarding.notifyYes')} onPress={allowNotifications} />
            <Button title={t('onboarding.notifyNo')} variant="secondary" onPress={finish} />
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, padding: spacing.lg, justifyContent: 'center', gap: spacing.md },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  body: { fontSize: 17, lineHeight: 24, color: colors.text },
  privacy: { fontSize: 15, color: colors.muted },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
});
