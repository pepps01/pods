import type { CreatorCard, ExploreResponse, SearchResponse, SearchType, StoryCard as Card } from '@pods/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SearchIcon } from '@/components/icons';
import { StoryCard } from '@/components/story-card';
import { Button, Card as Box, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { fonts, type Palette, radius, useColors, useStyles } from '@/theme';

const TYPES: { key: SearchType; label: string }[] = [
  { key: 'stories', label: 'Stories' },
  { key: 'creators', label: 'Writers' },
  { key: 'tags', label: 'Tags' },
];

/** Search, categories, featured picks, collections and trending (PRD §5 "Explore"). */
export default function Explore() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const { width } = useWindowDimensions();
  const tile = (width - 16 * 2 - 12) / 2;
  const [text, setText] = useState('');
  const [query, setQuery] = useState<{ q: string; type: SearchType } | null>(null);
  const [results, setResults] = useState<SearchResponse | null | undefined>(undefined);
  const [category, setCategory] = useState<{ slug: string; name: string } | null>(null);
  const [catStories, setCatStories] = useState<{ items: Card[]; nextCursor: string | null } | null | undefined>(undefined);
  const [explore, setExplore] = useState<ExploreResponse | null | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);

  const loadExplore = useCallback(async () => {
    setExplore(await api.explore().catch(() => null));
  }, []);
  useFocusEffect(
    useCallback(() => {
      void loadExplore();
    }, [loadExplore]),
  );

  const search = async (q: string, type: SearchType, cursor?: string) => {
    if (!q.trim()) return;
    setCategory(null);
    setQuery({ q, type });
    if (!cursor) setResults(undefined);
    const res = await api.search({ q, type, cursor, limit: 24 }).catch(() => null);
    setResults((cur) =>
      cursor && cur && res ? { ...res, stories: [...cur.stories, ...res.stories], creators: [...cur.creators, ...res.creators] } : res,
    );
  };

  const openCategory = async (slug: string, name: string, cursor?: string) => {
    setQuery(null);
    setCategory({ slug, name });
    if (!cursor) setCatStories(undefined);
    const page = await api.categoryStories(slug, { cursor, limit: 24 }).catch(() => null);
    setCatStories((cur) => (cursor && cur && page ? { items: [...cur.items, ...page.items], nextCursor: page.nextCursor } : page));
  };

  const clear = () => {
    setText('');
    setQuery(null);
    setCategory(null);
  };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadExplore();
              setRefreshing(false);
            }}
          />
        }
      >
        <Text style={s.h1}>Explore</Text>
        <View style={styles.search}>
          <SearchIcon color={colors.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void search(text, query?.type ?? 'stories')}
            placeholder="Search stories, writers and tags"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            accessibilityLabel="Search Pods"
            maxLength={100}
            style={styles.searchInput}
          />
          {(query || category) && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={clear} hitSlop={10}>
              <Text style={{ fontFamily: fonts.bold, color: colors.muted }}>✕</Text>
            </Pressable>
          )}
        </View>

        {query ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
              {TYPES.map((t) => (
                <Chip key={t.key} label={t.label} on={t.key === query.type} onPress={() => void search(query.q, t.key)} />
              ))}
            </View>
            {results === undefined ? (
              <ActivityIndicator color={colors.ember} />
            ) : results === null ? (
              <Box>
                <Text style={s.muted}>Search failed. Check your connection.</Text>
              </Box>
            ) : !results.stories.length && !results.creators.length && !results.tags.length ? (
              <Box>
                <Text style={s.muted}>Nothing found for “{query.q}”. Try fewer or different words.</Text>
              </Box>
            ) : query.type === 'stories' ? (
              <Grid items={results.stories} tile={tile} />
            ) : query.type === 'creators' ? (
              <Writers items={results.creators} />
            ) : (
              <View style={styles.wrap}>
                {results.tags.map((t) => (
                  <Chip
                    key={t.name}
                    label={`#${t.name} · ${t.storyCount}`}
                    onPress={() => {
                      setText(t.name);
                      void search(t.name, 'stories');
                    }}
                  />
                ))}
              </View>
            )}
            {results?.nextCursor && (
              <Button label="More results" variant="secondary" onPress={() => void search(query.q, query.type, results.nextCursor!)} />
            )}
          </>
        ) : category ? (
          <>
            <Text style={[s.label, { fontSize: 20 }]}>{category.name}</Text>
            {catStories === undefined ? (
              <ActivityIndicator color={colors.ember} />
            ) : !catStories?.items.length ? (
              <Box>
                <Text style={s.muted}>No stories in {category.name} yet.</Text>
              </Box>
            ) : (
              <Grid items={catStories.items} tile={tile} />
            )}
            {catStories?.nextCursor && (
              <Button label="Older stories" variant="secondary" onPress={() => void openCategory(category.slug, category.name, catStories.nextCursor!)} />
            )}
          </>
        ) : explore === undefined ? (
          <ActivityIndicator color={colors.ember} />
        ) : explore === null ? (
          <Box>
            <Text style={s.muted}>Explore could not be loaded. Pull down to try again.</Text>
          </Box>
        ) : (
          <>
            {explore.categories.length > 0 && (
              <Section title="Categories">
                <View style={styles.wrap}>
                  {explore.categories.map((c) => (
                    <Chip key={c.id} label={c.name} onPress={() => void openCategory(c.slug, c.name)} />
                  ))}
                </View>
              </Section>
            )}
            {explore.featuredStories.length > 0 && (
              <Section title="Featured">
                <Row items={explore.featuredStories} />
              </Section>
            )}
            {explore.featuredCreators.length > 0 && (
              <Section title="Writers to follow">
                <Writers items={explore.featuredCreators} />
              </Section>
            )}
            {explore.collections.map((c) => (
              <Section key={c.id} title={c.title} sub={c.description}>
                <Row items={c.stories} />
              </Section>
            ))}
            <Section title="Trending">
              {explore.trending.length ? <Grid items={explore.trending} tile={tile} /> : <Text style={s.muted}>Nothing is trending yet.</Text>}
            </Section>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const s = useUi();
  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text style={[s.label, { fontSize: 16 }]}>{title}</Text>
        {!!sub && <Text style={s.muted}>{sub}</Text>}
      </View>
      {children}
    </View>
  );
}

function Grid({ items, tile }: { items: Card[]; tile: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 }}>
      {items.map((st) => (
        <StoryCard key={st.id} story={st} width={tile} />
      ))}
    </View>
  );
}

function Row({ items }: { items: Card[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
      {items.map((st) => (
        <StoryCard key={st.id} story={st} width={140} />
      ))}
    </ScrollView>
  );
}

function Writers({ items }: { items: CreatorCard[] }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  return (
    <View style={{ gap: 8 }}>
      {items.map((c) => (
        <Pressable
          key={c.id}
          accessibilityRole="link"
          onPress={() => router.push(`/u/${c.username}`)}
          style={({ pressed }) => [styles.writer, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.avatar}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.surface }}>{c.displayName.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>
              {c.displayName}
            </Text>
            <Text numberOfLines={1} style={s.muted}>
              @{c.username} · {c.storyCount} stories · {c.followerCount} followers
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole={on === undefined ? 'button' : 'tab'}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      onPress={onPress}
      style={[styles.chip, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}
    >
      <Text style={[styles.chipText, on && { color: colors.surface }]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  search: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  writer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#2F5D50', alignItems: 'center', justifyContent: 'center' },
});
