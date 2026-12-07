import { ApiError } from '@pods/api-client';
import {
  COMMENT_MAX_CHARS,
  REPORT_REASON_LABELS,
  ReportReason,
  type Comment,
  type CommentReply,
  type Engagement,
  type ReportTarget,
} from '@pods/contracts';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookmarkIcon, CommentIcon, FlagIcon, HeartIcon, ShareIcon } from '@/components/icons';
import { api } from '@/lib/api';
import { compactCount, timeAgo } from '@/lib/format';
import { fonts, nightColors, type Palette, useColors, useStyles } from '@/theme';

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : fallback;

export function useEngagement(storyId: string) {
  const [state, setState] = useState<Engagement | null>(null);
  useEffect(() => {
    let live = true;
    api.engagement
      .get(storyId)
      .then((e) => live && setState(e))
      .catch(() => live && setState(null));
    return () => {
      live = false;
    };
  }, [storyId]);
  return [state, setState] as const;
}

export type Sheet = { kind: 'comments' } | { kind: 'report'; target: ReportTarget; id: string; label: string };

/** Like, comments, save, share and report on the dark reader. */
export function StoryActions({
  storyId,
  title,
  shareUrl,
  signedIn,
  isOwner,
  engagement,
  setEngagement,
  open,
}: {
  storyId: string;
  title: string;
  shareUrl: string;
  signedIn: boolean;
  isOwner: boolean;
  engagement: Engagement | null;
  setEngagement: (e: Engagement) => void;
  open: (s: Sheet) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const needAccount = () => router.push('/login');

  const toggleLike = async () => {
    if (!signedIn) return needAccount();
    if (!engagement) return;
    const before = engagement;
    const liked = !engagement.liked;
    setEngagement({ ...engagement, liked, likesCount: engagement.likesCount + (liked ? 1 : -1) });
    try {
      const r = liked ? await api.engagement.like(storyId) : await api.engagement.unlike(storyId);
      setEngagement({ ...before, liked: r.liked, likesCount: r.likesCount });
    } catch {
      setEngagement(before);
    }
  };

  const toggleSave = async () => {
    if (!signedIn) return needAccount();
    if (!engagement) return;
    const before = engagement;
    setEngagement({ ...engagement, bookmarked: !engagement.bookmarked });
    try {
      const r = before.bookmarked ? await api.engagement.unbookmark(storyId) : await api.engagement.bookmark(storyId);
      setEngagement({ ...before, bookmarked: r.bookmarked });
    } catch {
      setEngagement(before);
      Alert.alert('Not saved', 'Check your connection and try again.');
    }
  };

  const share = () => void Share.share({ message: `${title || 'A story on Pods'} ${shareUrl}`, url: shareUrl }).catch(() => undefined);

  const white = nightColors.surface; // the action bar sits on the reader's night surface
  return (
    <View style={styles.actions}>
      <ActionButton label={engagement?.liked ? 'Unlike' : 'Like'} selected={!!engagement?.liked} onPress={() => void toggleLike()}>
        <HeartIcon size={22} color={engagement?.liked ? colors.ember : white} filled={!!engagement?.liked} />
        {engagement && <Text style={styles.count}>{compactCount(engagement.likesCount)}</Text>}
      </ActionButton>
      <ActionButton label="Comments" onPress={() => open({ kind: 'comments' })}>
        <CommentIcon size={22} color={white} />
        {engagement && <Text style={styles.count}>{compactCount(engagement.commentsCount)}</Text>}
      </ActionButton>
      <ActionButton label={engagement?.bookmarked ? 'Remove from Saved' : 'Save'} selected={!!engagement?.bookmarked} onPress={() => void toggleSave()}>
        <BookmarkIcon size={22} color={white} filled={!!engagement?.bookmarked} />
      </ActionButton>
      <ActionButton label="Share" onPress={share}>
        <ShareIcon size={22} color={white} />
      </ActionButton>
      {signedIn && !isOwner && (
        <ActionButton label="Report this story" onPress={() => open({ kind: 'report', target: 'story', id: storyId, label: 'this story' })}>
          <FlagIcon size={20} color={white} />
        </ActionButton>
      )}
    </View>
  );
}

function ActionButton({ label, selected, onPress, children }: { label: string; selected?: boolean; onPress: () => void; children: React.ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
    >
      {children}
    </Pressable>
  );
}

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.sheetHeader}>
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {title}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close} hitSlop={8}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 20, color: colors.ink }}>✕</Text>
      </Pressable>
    </View>
  );
}

export function CommentsModal({
  storyId,
  signedIn,
  onClose,
  onCountChange,
}: {
  storyId: string;
  signedIn: boolean;
  onClose: () => void;
  onCountChange: (delta: number) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [items, setItems] = useState<Comment[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  const load = async (cursor?: string) => {
    setFailed(false);
    try {
      const page = await api.comments.list(storyId, cursor);
      setItems((cur) => (cursor && cur ? [...cur, ...page.items] : page.items));
      setNext(page.nextCursor);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    let live = true;
    api.comments
      .list(storyId)
      .then((page) => {
        if (!live) return;
        setItems(page.items);
        setNext(page.nextCursor);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [storyId]);

  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      if (replyTo) {
        const reply = await api.comments.reply(replyTo.id, body);
        setItems((cur) => (cur ?? []).map((c) => (c.id === replyTo.id ? { ...c, replies: [...c.replies, reply] } : c)));
      } else {
        const created = await api.comments.create(storyId, body);
        setItems((cur) => [created, ...(cur ?? [])]);
      }
      onCountChange(1);
      setBody('');
      setReplyTo(null);
    } catch (e) {
      Alert.alert('Not sent', errorText(e, 'Your comment was not sent. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string) =>
    Alert.alert('Remove this comment?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.comments.remove(id);
            const gone = (c: CommentReply): CommentReply =>
              c.id === id ? { ...c, removed: true, body: null, author: null, canDelete: false } : c;
            setItems((cur) =>
              (cur ?? [])
                .map((c) => ({ ...gone(c), replies: c.replies.map(gone) }))
                .filter((c) => !c.removed || c.replies.some((r) => !r.removed)),
            );
            onCountChange(-1);
          } catch (e) {
            Alert.alert('Not removed', errorText(e, 'Try again.'));
          }
        },
      },
    ]);

  const row = (c: CommentReply, reply: boolean, threadId: string) => (
    <View key={c.id} style={[styles.comment, reply && { marginLeft: 40 }]}>
      <View style={[styles.commentAvatar, reply && { width: 28, height: 28 }]}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.body }}>{c.author?.displayName.slice(0, 1).toUpperCase() ?? '·'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        {c.removed ? (
          <Text style={styles.removed}>Comment removed</Text>
        ) : (
          <>
            <Text style={styles.meta}>
              <Text style={{ fontFamily: fonts.bold, color: colors.ink }} onPress={() => router.push(`/u/${c.author!.username}`)}>
                {c.author!.displayName}
              </Text>
              {c.isWriter ? '  · Writer' : ''}
              {`  ${timeAgo(c.createdAt)}`}
            </Text>
            <Text style={styles.commentBody}>{c.body}</Text>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {signedIn && (
                <LinkText
                  label="Reply"
                  onPress={() => {
                    setReplyTo({ id: threadId, name: c.author!.displayName });
                    input.current?.focus();
                  }}
                />
              )}
              {c.canDelete && <LinkText label="Remove" onPress={() => remove(c.id)} />}
              {signedIn && !c.canDelete && <LinkText label="Report" onPress={() => setReporting(c.id)} />}
            </View>
          </>
        )}
      </View>
    </View>
  );

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SheetHeader title="Comments" onClose={onClose} />
          {items === null ? (
            <View style={styles.center}>
              {failed ? (
                <Text style={styles.muted} onPress={() => void load()}>
                  Comments did not load. Tap to try again.
                </Text>
              ) : (
                <ActivityIndicator color={colors.ember} />
              )}
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(c) => c.id}
              contentContainerStyle={{ padding: 16, gap: 18, flexGrow: 1 }}
              ListEmptyComponent={<Text style={[styles.muted, { textAlign: 'center', marginTop: 24 }]}>No comments yet. Say what you thought.</Text>}
              renderItem={({ item }) => (
                <View style={{ gap: 12 }}>
                  {row(item, false, item.id)}
                  {item.replies.map((r) => row(r, true, item.id))}
                </View>
              )}
              onEndReached={() => next && void load(next)}
              onEndReachedThreshold={0.4}
            />
          )}
          {signedIn ? (
            <View style={styles.composer}>
              {replyTo && (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.muted}>Replying to {replyTo.name}</Text>
                  <LinkText label="Cancel" onPress={() => setReplyTo(null)} />
                </View>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <TextInput
                  ref={input}
                  value={body}
                  onChangeText={setBody}
                  maxLength={COMMENT_MAX_CHARS}
                  multiline
                  placeholder={replyTo ? 'Write a reply' : 'Add a comment'}
                  placeholderTextColor={colors.muted}
                  accessibilityLabel={replyTo ? 'Your reply' : 'Your comment'}
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy || !body.trim() }}
                  disabled={busy || !body.trim()}
                  onPress={() => void send()}
                  style={[styles.send, (busy || !body.trim()) && { opacity: 0.4 }]}
                >
                  <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.surface }}>{busy ? 'Sending' : 'Send'}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable style={styles.composer} onPress={() => router.push('/login')} accessibilityRole="link">
              <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.ink }}>
                <Text style={{ fontFamily: fonts.bold }}>Sign in</Text> to join the conversation.
              </Text>
            </Pressable>
          )}
        </KeyboardAvoidingView>
        {reporting && <ReportModal target="comment" id={reporting} label="this comment" onClose={() => setReporting(null)} />}
      </SafeAreaView>
    </Modal>
  );
}

function LinkText({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ paddingVertical: 4 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.muted }}>{label}</Text>
    </Pressable>
  );
}

export function ReportModal({ target, id, label, onClose }: { target: ReportTarget; id: string; label: string; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');

  const submit = async () => {
    if (!reason) return;
    setState('busy');
    try {
      await api.report({ targetType: target, targetId: id, reason, details: details.trim() || undefined });
      setState('done');
    } catch (e) {
      setState('idle');
      Alert.alert('Not sent', errorText(e, 'Your report was not sent. Try again.'));
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={['top', 'bottom']}>
        <SheetHeader title={`Report ${label}`} onClose={onClose} />
        {state === 'done' ? (
          <View style={{ padding: 20, gap: 12 }}>
            <Text style={styles.sheetTitle}>Thanks for telling us</Text>
            <Text style={styles.muted}>Our moderators will look at it. You will not be named to the writer.</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.send, { alignSelf: 'flex-start' }]}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.surface }}>Done</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ padding: 16, gap: 4 }}>
            <Text style={[styles.muted, { marginBottom: 8 }]}>What is wrong with {label}?</Text>
            <View accessibilityRole="radiogroup">
              {ReportReason.options.map((r) => (
                <Pressable
                  key={r}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: reason === r }}
                  onPress={() => setReason(r)}
                  style={styles.reason}
                >
                  <View style={[styles.radio, reason === r && { borderColor: colors.ember }]}>
                    {reason === r && <View style={styles.radioDot} />}
                  </View>
                  <Text style={{ fontFamily: fonts.regular, fontSize: 15, color: colors.ink }}>{REPORT_REASON_LABELS[r]}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={details}
              onChangeText={setDetails}
              maxLength={500}
              multiline
              placeholder="Anything else? (optional)"
              placeholderTextColor={colors.muted}
              accessibilityLabel="More details, optional"
              style={[styles.input, { minHeight: 80, marginTop: 8 }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !reason || state === 'busy' }}
              disabled={!reason || state === 'busy'}
              onPress={() => void submit()}
              style={[styles.send, { alignSelf: 'flex-start', marginTop: 12 }, (!reason || state === 'busy') && { opacity: 0.4 }]}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.surface }}>{state === 'busy' ? 'Sending' : 'Send report'}</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center' },
  action: { minWidth: 44, height: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  count: { fontFamily: fonts.bold, fontSize: 13, color: nightColors.surface },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  comment: { flexDirection: 'row', gap: 10 },
  commentAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  commentBody: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.body, marginTop: 2 },
  removed: { fontFamily: fonts.italic, fontSize: 14, color: colors.muted },
  composer: { borderTopWidth: 1, borderTopColor: colors.line, padding: 12, gap: 6 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ground,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  send: { height: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ember },
});
