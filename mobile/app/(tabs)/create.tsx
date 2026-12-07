import type { StoryStatus, StudioStory } from '@pods/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, type Palette, radius, useColors } from '@/theme';

const statusLook = (colors: Palette): Record<StoryStatus, { label: string; bg: string; fg: string }> => ({
  draft: { label: 'Draft', bg: colors.chip, fg: colors.body },
  scheduled: { label: 'Scheduled', bg: colors.warningSoft, fg: colors.warning },
  published: { label: 'Published', bg: colors.successSoft, fg: colors.success },
  hidden: { label: 'Hidden', bg: colors.emberSoft, fg: colors.emberDeep },
});

function StatusPill({ status }: { status: StoryStatus }) {
  const st = statusLook(useColors())[status];
  return (
    <View style={{ backgroundColor: st.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: st.fg }}>{st.label}</Text>
    </View>
  );
}

const when = (s: StudioStory) => {
  const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  if (s.status === 'scheduled' && s.scheduledAt) return `Goes live ${fmt(s.scheduledAt)}`;
  if (s.status === 'published' && s.publishedAt) return `Published ${fmt(s.publishedAt)}`;
  return `Edited ${fmt(s.updatedAt)}`;
};

/** Create tab: the writer's stories (Studio) and the way into the editor. */
export default function Create() {
  const colors = useColors();
  const s = useUi();
  const { user, loading } = useAuth();
  const [items, setItems] = useState<StudioStory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const canWrite = user?.role === 'creator' || user?.role === 'admin';

  const load = useCallback(async () => {
    if (!canWrite) return;
    try {
      setItems((await api.studio.stories({ limit: 50 })).items);
      setError(null);
    } catch {
      setError('Could not load your stories. Pull to retry.');
    }
  }, [canWrite]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (loading) {
    return (
      <SafeAreaView style={[s.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.ink} />
      </SafeAreaView>
    );
  }

  if (!user || !canWrite) {
    return (
      <SafeAreaView style={s.screen} edges={['top']}>
        <View style={{ padding: 16, gap: 16 }}>
          <Text style={s.h1}>Write a story</Text>
          <Card style={{ gap: 14 }}>
            <Text style={s.body}>
              {!user
                ? 'Sign in with a creator account to write and publish stories.'
                : 'Your account is a reader account. Switch on creator mode in your account settings (confirm your email first).'}
            </Text>
            {!user && <Button label="Sign in" onPress={() => router.push('/login')} />}
            {user && <Button label="Become a creator" onPress={() => router.push('/settings')} />}
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <FlatList
        data={items ?? []}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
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
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 6 }}>
            <Text style={s.h1}>Your stories</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="+ Write a story" onPress={() => router.push('/studio/new')} style={{ flex: 1 }} />
              <Button label="Earnings" variant="secondary" onPress={() => router.push('/earnings')} />
            </View>
            {error && <Text style={{ fontFamily: fonts.bold, color: colors.emberText }}>{error}</Text>}
          </View>
        }
        ListEmptyComponent={
          items ? (
            <Card>
              <Text style={s.body}>Nothing yet. Paste a story and Pods splits it into segments for you.</Text>
            </Card>
          ) : (
            <ActivityIndicator color={colors.ink} />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/studio/${item.id}`)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              gap: 14,
              alignItems: 'center',
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.line,
              padding: 12,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <View style={{ width: 44, height: 60, borderRadius: radius.tile, backgroundColor: item.coverColor }} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 16, color: item.title ? colors.ink : colors.muted }}>
                {item.title || 'Untitled'}
              </Text>
              <StatusPill status={item.status} />
              <Text style={s.muted}>
                {item.segmentCount} segments · {when(item)}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
