import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { t } from '../../i18n/i18n';
import { colors, spacing } from '../../theme';
import { recordError } from './errorLog';

/** Shown instead of a blank screen when a screen throws while rendering. */
export function ErrorScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => recordError(error), [error]);
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <Text style={styles.title}>{t('errorScreen.title')}</Text>
        <Text style={styles.text}>{t('errorScreen.body')}</Text>
      </View>
      <Button title={t('errorScreen.retry')} onPress={retry} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: spacing.lg, justifyContent: 'space-between' },
  body: { flex: 1, justifyContent: 'center', gap: spacing.md },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  text: { fontSize: 16, color: colors.muted },
});
