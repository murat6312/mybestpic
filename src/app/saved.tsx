import { Image } from 'expo-image';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { savedFrames } from '../db/db';
import { cardUri } from '../features/deck/cardUri';
import { t } from '../i18n/i18n';
import { colors, spacing } from '../theme';

const COLUMNS = 3;

export default function Saved() {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<{ saved_asset_id: string; card_path: string }[]>([]);

  useFocusEffect(
    useCallback(() => {
      savedFrames().then(setItems);
    }, []),
  );

  const size = (width - spacing.md * 2 - spacing.xs * (COLUMNS - 1)) / COLUMNS;
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: t('saved.title') }} />
      <FlatList
        data={items}
        numColumns={COLUMNS}
        keyExtractor={(item) => item.saved_asset_id}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={{ gap: spacing.xs }}
        ListEmptyComponent={<Text style={styles.empty}>{t('saved.empty')}</Text>}
        renderItem={({ item }) => (
          <Image source={{ uri: cardUri(item.card_path) }} style={{ width: size, height: size * 1.33, borderRadius: 8 }} contentFit="cover" />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  grid: { padding: spacing.md, gap: spacing.xs },
  empty: { color: colors.muted, textAlign: 'center', marginTop: spacing.xl },
});
