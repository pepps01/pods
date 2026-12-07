import type { LibraryItem, LibraryTab } from '@pods/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StoryCard } from '@/components/story-card';
import { Button, Card, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

// Saved arrives with bookmarks (M5).
const TABS: { key: LibraryTab; label: string; empty: string }[] = [
  { key: 'reading', label: 'Reading', empty: 'Stories you have started and not finished show up here.' },
  { key: 'saved', label: 'Saved', empty: 'Tap the bookmark in the reader to save a story for later.' },
  { key: 'history', label: 'History', empty: 'Everything you read shows up here, newest first.' },
];

export default function Library() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const { user, loading } = useAuth();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<LibraryTab>('reading');
  const [items, setItems] = useState<LibraryItem[] | null | undefined>(undefined);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const tile = (width - 16 * 2 - 12) / 2;

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const page = await api.library({ tab, limit: 24 });
      setItems(page.items);
      setCursor(page.nextCursor);
    } catch {
      setItems(null);
    }
  }, [user, tab]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const more = async () => {
    if (!cursor) return;
    const page = await api.library({ tab, cursor, limit: 24 }).catch(() => null);
    if (!page) return;
    setItems((cur) => [...(cur ?? []), ...page.items]);
    setCursor(page.nextCursor);
  };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16 }}
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          ) : undefined
        }
      >
        <Text style={s.h1}>Library</Text>
        {loading ? (
          <ActivityIndicator color={colors.ember} />
        ) : !user ? (
          <Card style={{ gap: 12 }}>
            <Text style={s.body}>Sign in to keep your place in every story, on any device.</Text>
            <Button label="Sign in" onPress={() => router.push('/login')} />
          </Card>
        ) : (
          <>
            <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
              {TABS.map((t) => {
                const on = t.key === tab;
                return (
                  <Pressable
                    key={t.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setItems(undefined);
                      setTab(t.key);
                    }}
                    style={[styles.tab, on && styles.tabOn]}
                  >
                    <Text style={[styles.tabText, on && { color: colors.surface }]}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {items === undefined ? (
              <ActivityIndicator color={colors.ember} />
            ) : items === null ? (
              <Card>
                <Text style={s.muted}>Could not load your library. Pull down to try again.</Text>
              </Card>
            ) : items.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 }}>
                {items.map((r) => (
                  <StoryCard key={r.story.id} story={r.story} progress={r.progress} width={tile} />
                ))}
              </View>
            ) : (
              <Card>
                <Text style={s.muted}>{TABS.find((t) => t.key === tab)!.empty}</Text>
              </Card>
            )}
            {cursor && <Button label="Older" variant="secondary" onPress={() => void more()} />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  tab: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tabText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
});
