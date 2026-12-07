import { formatMoney, type NotificationItem } from '@pods/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

const B = ({ children }: { children: React.ReactNode }) => <Text style={{ fontFamily: fonts.bold }}>{children}</Text>;

function describe(n: NotificationItem, colors: Palette): { text: React.ReactNode; go: (() => void) | null } {
  const who = <B>{n.actor?.displayName ?? 'Someone'}</B>;
  const title = <B>{n.story?.title || 'your story'}</B>;
  const quote = n.comment ? <Text style={{ color: colors.muted }}> “{n.comment.excerpt}”</Text> : null;
  const reason = n.reason ? <Text style={{ color: colors.muted }}>{`\nReason: ${n.reason}`}</Text> : null;
  const story = n.story;
  const openStory = story ? () => router.push(`/s/${story.slug ?? story.id}`) : null;
  switch (n.type) {
    case 'story.published':
      return { text: <>{who} published {title}</>, go: openStory };
    case 'story.liked':
      return { text: <>{who} liked {title}</>, go: openStory };
    case 'story.commented':
      return { text: <>{who} commented on {title}:{quote}</>, go: openStory };
    case 'comment.replied':
      return { text: <>{who} replied to your comment on {title}:{quote}</>, go: openStory };
    case 'user.followed': {
      const actor = n.actor;
      return { text: <>{who} started following you</>, go: actor ? () => router.push(`/u/${actor.username}`) : null };
    }
    case 'story.hidden':
      return { text: <>Moderators hid {title}. Readers cannot open it for now.{reason}</>, go: story ? () => router.push(`/studio/${story.id}`) : null };
    case 'story.restored':
      return { text: <>{title} is visible to readers again.{reason}</>, go: openStory };
    case 'comment.removed':
      return { text: <>Moderators removed your comment on {title}.{reason}</>, go: openStory };
    case 'story.unlocked':
      return {
        text: (
          <>
            {who} unlocked {title}
            {n.amountMinor ? <> for <B>{formatMoney(n.amountMinor)}</B></> : null}
          </>
        ),
        go: openStory,
      };
    case 'tip.received': {
      const amount = <B>{n.amountMinor ? formatMoney(n.amountMinor) : 'a tip'}</B>;
      const note = n.message ? <Text style={{ color: colors.muted }}> “{n.message}”</Text> : null;
      return { text: <>{who} sent you {amount}{n.story ? <> for {title}</> : null}.{note}</>, go: openStory };
    }
    case 'withdrawal.paid':
      return { text: <>Your withdrawal of <B>{n.amountMinor ? formatMoney(n.amountMinor) : ''}</B> has been paid to your bank.</>, go: () => router.push('/earnings') };
    case 'withdrawal.failed':
      return {
        text: <>Your withdrawal of <B>{n.amountMinor ? formatMoney(n.amountMinor) : ''}</B> failed. The money is back in your balance.{reason}</>,
        go: () => router.push('/earnings'),
      };
  }
}

/** Notifications list. Opening it marks everything read; new ones stay highlighted for this visit. */
export default function NotificationsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[] | null | undefined>(undefined);
  const [next, setNext] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const page = await api.notifications.list();
      setItems(page.items);
      setNext(page.nextCursor);
      if (page.unreadCount > 0) void api.notifications.markRead().catch(() => undefined);
    } catch {
      setItems(null);
    }
  }, [user]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const more = async () => {
    if (!next) return;
    const page = await api.notifications.list(next).catch(() => null);
    if (!page) return;
    setItems((cur) => [...(cur ?? []), ...page.items]);
    setNext(page.nextCursor);
  };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 22, color: colors.ink }}>‹</Text>
        </Pressable>
        <Text style={s.h1} accessibilityRole="header">
          Notifications
        </Text>
      </View>
      {!user ? (
        <View style={{ padding: 16 }}>
          <Card>
            <Text style={s.muted}>Sign in to see likes, comments, replies and new stories from writers you follow.</Text>
            <Button label="Sign in" onPress={() => router.push('/login')} style={{ marginTop: 12 }} />
          </Card>
        </View>
      ) : items === undefined ? (
        <ActivityIndicator color={colors.ember} style={{ marginTop: 32 }} />
      ) : items === null ? (
        <View style={{ padding: 16 }}>
          <Card>
            <Text style={s.muted}>Notifications did not load. Pull down to try again.</Text>
          </Card>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingBottom: 32, flexGrow: 1 }}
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
          onEndReached={() => void more()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            <View style={{ padding: 16 }}>
              <Card>
                <Text style={[s.label, { fontSize: 17 }]}>Nothing yet</Text>
                <Text style={s.muted}>New stories from writers you follow, likes, comments, replies and new followers show up here.</Text>
              </Card>
            </View>
          }
          renderItem={({ item: n }) => {
            const { text, go } = describe(n, colors);
            return (
              <Pressable
                accessibilityRole={go ? 'link' : undefined}
                onPress={go ?? undefined}
                disabled={!go}
                style={({ pressed }) => [styles.row, !n.read && { backgroundColor: colors.emberSoft }, pressed && { opacity: 0.8 }]}
              >
                <View style={[styles.avatar, { backgroundColor: n.story?.coverColor ?? '#2F5D50' }]}>
                  <Text style={{ fontFamily: fonts.black, fontSize: 15, color: colors.surface }}>
                    {(n.actor?.displayName ?? 'P').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.text}>{text}</Text>
                <Text style={styles.time}>{timeAgo(n.createdAt)}</Text>
                {!n.read && <View style={styles.dot} accessibilityLabel="New" />}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.surface,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  time: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ember, marginTop: 6 },
});
