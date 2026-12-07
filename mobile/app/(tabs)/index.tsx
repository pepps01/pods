import type { CategoryResponse, HealthResponse, LibraryItem, Ring, StoryCardList } from '@pods/contracts';
import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BellIcon, PlusIcon, SearchIcon } from '@/components/icons';
import { StoryCard } from '@/components/story-card';
import { Button, Card, useUi, Wordmark } from '@/components/ui';
import { api, API_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

const FEEDS = [
  { key: 'following', label: 'Following' },
  { key: 'for-you', label: 'For you' },
  { key: 'trending', label: 'Trending' },
  { key: 'new', label: 'New' },
] as const;
type Feed = (typeof FEEDS)[number]['key'];

const EMPTY: Record<Feed, string> = {
  following: 'Follow writers to see their new stories here. Find some in Explore.',
  'for-you': 'You have read everything we would pick for you. Try Trending or Explore.',
  trending: 'Nothing is trending yet.',
  new: 'Published stories show up here.',
};

export default function Home() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const [health, setHealth] = useState<HealthResponse | null | undefined>(undefined);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [feed, setFeed] = useState<Feed>('for-you');
  const [list, setList] = useState<StoryCardList | null | undefined>(undefined);
  const [reading, setReading] = useState<LibraryItem[]>([]);
  const [rings, setRings] = useState<Ring[]>([]);
  const [unread, setUnread] = useState(0);
  const canWrite = user?.role === 'creator' || user?.role === 'admin';
  const [refreshing, setRefreshing] = useState(false);
  const tile = (width - 16 * 2 - 12) / 2;

  const load = useCallback(async () => {
    const q = { limit: 24 };
    const feedCall =
      feed === 'following'
        ? user
          ? api.feed.following(q)
          : Promise.resolve({ items: [], nextCursor: null })
        : feed === 'trending'
          ? api.feed.trending(q)
          : feed === 'new'
            ? api.feed.latest(q)
            : api.feed.forYou(q);
    const [h, c, l, r, g, u] = await Promise.allSettled([
      api.health(),
      api.categories.list(),
      feedCall,
      user ? api.library({ tab: 'reading', limit: 8 }) : Promise.resolve(null),
      user ? api.feed.rings() : Promise.resolve(null),
      user ? api.notifications.unreadCount() : Promise.resolve(null),
    ]);
    setHealth(h.status === 'fulfilled' ? h.value : null);
    setCategories(c.status === 'fulfilled' ? c.value.items : []);
    setList(l.status === 'fulfilled' ? l.value : null);
    setReading(r.status === 'fulfilled' && r.value ? r.value.items : []);
    setRings(g.status === 'fulfilled' && g.value ? g.value.items : []);
    setUnread(u.status === 'fulfilled' && u.value ? u.value.count : 0);
  }, [user, feed]);

  const more = async () => {
    if (!list?.nextCursor) return;
    const q = { cursor: list.nextCursor, limit: 24 };
    const call =
      feed === 'following' ? api.feed.following(q) : feed === 'trending' ? api.feed.trending(q) : feed === 'new' ? api.feed.latest(q) : api.feed.forYou(q);
    const page = await call.catch(() => null);
    if (page) setList((cur) => ({ items: [...(cur?.items ?? []), ...page.items], nextCursor: page.nextCursor }));
  };

  // Reload whenever Home comes back into view (e.g. after closing the reader).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.header}>
          <Wordmark />
          <View style={{ flexDirection: 'row' }}>
            <Link href="/explore" asChild>
              <Pressable accessibilityLabel="Search" style={styles.iconBtn}>
                <SearchIcon color={colors.ink} />
              </Pressable>
            </Link>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
              onPress={() => router.push('/notifications')}
              style={styles.iconBtn}
            >
              <BellIcon color={colors.ink} />
              {unread > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {(canWrite || rings.length > 0) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {canWrite && (
              <Link href="/create" asChild>
                <Pressable accessibilityRole="button" accessibilityLabel="New pod" style={styles.ringWrap}>
                  <View style={styles.newRing}>
                    <PlusIcon color={colors.ink} />
                  </View>
                  <Text style={styles.ringLabel}>New pod</Text>
                </Pressable>
              </Link>
            )}
            {rings.map((r) => (
              <Pressable
                key={r.creator.id}
                accessibilityRole="link"
                accessibilityLabel={`${r.creator.displayName}${r.unseen ? `, ${r.newCount} new` : ''}`}
                onPress={() => router.push(`/s/${r.story.slug ?? r.story.id}`)}
                style={styles.ringWrap}
              >
                <View style={[styles.ring, { borderColor: r.unseen ? colors.ember : colors.lineStrong }]}>
                  <View style={[styles.ringInner, { backgroundColor: r.story.coverColor }]}>
                    <Text style={{ fontFamily: fonts.black, fontSize: 18, color: colors.surface }}>
                      {r.creator.displayName.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={[styles.ringLabel, !r.unseen && { color: colors.muted }]}>
                  {r.creator.displayName.split(' ')[0]}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {reading.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={[s.label, { fontSize: 16 }]}>Continue reading</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {reading.map((r) => (
                <StoryCard key={r.story.id} story={r.story} progress={r.progress} width={128} />
              ))}
            </ScrollView>
          </View>
        )}

        <View style={{ gap: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
            {FEEDS.map((f) => {
              const on = f.key === feed;
              return (
                <Pressable
                  key={f.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setList(undefined);
                    setFeed(f.key);
                  }}
                  style={[styles.chip, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}
                >
                  <Text style={[styles.chipText, on && { color: colors.surface }]}>{f.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {feed === 'following' && !user ? (
            <Card style={{ alignItems: 'center', gap: 10 }}>
              <Text style={[s.label, { fontSize: 17 }]}>Follow writers you love</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>Sign in to see new stories from the writers you follow.</Text>
              <Button label="Sign in" onPress={() => router.push('/login')} />
            </Card>
          ) : list === undefined ? null : list === null ? (
            <Card>
              <Text style={s.muted}>Stories could not be loaded. Pull down to try again.</Text>
            </Card>
          ) : list.items.length ? (
            <>
              <View style={styles.grid}>
                {list.items.map((st) => (
                  <StoryCard key={st.id} story={st} width={tile} />
                ))}
              </View>
              {list.nextCursor && <Button label="More stories" variant="secondary" onPress={() => void more()} />}
            </>
          ) : (
            <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
              <Text style={[s.label, { fontSize: 17 }]}>Nothing here yet</Text>
              <Text style={[s.muted, { textAlign: 'center', marginTop: 4 }]}>{EMPTY[feed]}</Text>
            </Card>
          )}
        </View>

        <View style={{ gap: 10 }}>
          <Text style={[s.label, { fontSize: 16 }]}>Browse by category</Text>
          {categories.length ? (
            <View style={styles.chips}>
              {categories.map((c) => (
                <View key={c.id} style={styles.chip}>
                  <Text style={styles.chipText}>{c.name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={s.muted}>Categories appear once the API is reachable.</Text>
          )}
        </View>

        <Card style={{ gap: 4 }}>
          <Text style={s.label}>API status</Text>
          {health === undefined ? (
            <Text style={s.muted}>Checking…</Text>
          ) : health ? (
            <Text style={[s.muted, { color: health.status === 'ok' ? colors.success : colors.emberText }]}>
              {health.status === 'ok' ? 'All systems up' : 'Degraded'} · {health.version}
            </Text>
          ) : (
            <Text style={[s.muted, { color: colors.emberText }]}>Can't reach {API_URL}</Text>
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  content: { padding: 16, gap: 18, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.surface },
  ringWrap: { width: 64, alignItems: 'center', gap: 6 },
  newRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringLabel: { fontFamily: fonts.bold, fontSize: 11, color: colors.ink, maxWidth: 64 },
  ring: { width: 64, height: 64, borderRadius: 32, borderWidth: 2.5, padding: 2.5 },
  ringInner: { flex: 1, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
});
