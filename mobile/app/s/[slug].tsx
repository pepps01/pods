import { ApiError } from '@pods/api-client';
import type { ReaderSegment, ReaderStory, StoryCard } from '@pods/contracts';
import { PREFETCH_AHEAD, readDurationMs, startIndex } from '@pods/segmenter';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Image,
AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FollowButton } from '@/components/follow-button';
import { Paywall, TipModal } from '@/components/payments';
import { CommentsModal, ReportModal, StoryActions, useEngagement, type Sheet } from '@/components/story-social';
import { track } from '@/lib/analytics';
import { api, SITE_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nightColors as colors, fonts } from '@/theme';

const PAGE = 20;
const HOLD_MS = 250;
const SWIPE_PX = 50;
const SAVE_DEBOUNCE_MS = 2000;
const MAX_BARS = 60;
const AUTO_KEY = 'pods.reader.autoAdvance';

/** Loads the story (with the reader's saved place) and the segments around it. */
export default function ReaderScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error'; message: string }
    | { kind: 'ready'; story: ReaderStory; segs: Record<number, ReaderSegment>; total: number; startAt: number; following: boolean }
  >({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Wait for the stored session, so a signed-in reader gets their saved place.
    if (authLoading || !slug) return;
    let live = true;
    (async () => {
      try {
        const story = await api.reader.story(slug);
        const startAt = startIndex(story.progress, story.segmentCount);
        const from = Math.max(0, startAt - 2);
        const [page, creator] = await Promise.all([
          api.reader.segments(story.id, { from, limit: PAGE }),
          // Only for the Follow button; the reader works without it.
          api.users.profile(story.creator.username).catch(() => null),
        ]);
        if (!live) return;
        const segs = Object.fromEntries(page.items.map((s, k) => [from + k, s]));
        setState({
          kind: 'ready',
          story,
          segs,
          total: page.total,
          startAt: Math.min(startAt, Math.max(page.total - 1, 0)),
          following: creator?.isFollowing ?? false,
        });
      } catch (e) {
        if (!live) return;
        setState({
          kind: 'error',
          message:
            e instanceof ApiError && e.status === 404
              ? 'This story is not available. It may have been unpublished.'
              : 'Could not load the story. Check your connection and try again.',
        });
      }
    })();
    return () => {
      live = false;
    };
  }, [slug, authLoading, attempt]);

  if (state.kind !== 'ready' || !state.total) {
    return (
      <SafeAreaView style={[styles.screen, { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }]}>
        <StatusBar style="light" />
        {state.kind === 'loading' ? (
          <ActivityIndicator color={colors.ember} accessibilityLabel="Loading story" />
        ) : (
          <>
            <Text style={[styles.body, { fontSize: 17, textAlign: 'center' }]}>
              {state.kind === 'error' ? state.message : 'This story has no segments yet.'}
            </Text>
            {state.kind === 'error' && <LightButton label="Try again" onPress={() => setAttempt((a) => a + 1)} />}
            <LightButton label="Close" outline onPress={close} />
          </>
        )}
      </SafeAreaView>
    );
  }
  return <Reader key={state.story.id} {...state} signedIn={!!user} />;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function Reader({
  story,
  segs: initialSegs,
  total,
  startAt,
  signedIn,
  following,
}: {
  story: ReaderStory;
  segs: Record<number, ReaderSegment>;
  total: number;
  startAt: number;
  signedIn: boolean;
  following: boolean;
}) {
  const { width } = useWindowDimensions();
  const [segs, setSegs] = useState(initialSegs);
  const [index, setIndex] = useState(startAt); // `total` = end screen
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [background, setBackground] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [autoPref, setAutoPref] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [tipping, setTipping] = useState(false);
  const [engagement, setEngagement] = useEngagement(story.id);
  const actions = (
    <StoryActions
      storyId={story.id}
      title={story.title}
      shareUrl={`${SITE_URL}/s/${story.slug ?? story.id}`}
      signedIn={signedIn}
      isOwner={story.isOwner}
      engagement={engagement}
      setEngagement={setEngagement}
      open={setSheet}
    />
  );
  const [retry, setRetry] = useState(0);
  const [related, setRelated] = useState<StoryCard[] | null>(null);

  const auto = autoPref ?? !reducedMotion;
  const atEnd = index >= total;
  const seg = atEnd ? undefined : segs[index];
  const open = seg && !seg.locked ? seg : undefined;
  // Auto-advance stops at the paywall.
  const running = auto && !paused && !held && !background && !sheet && !tipping && !!open;
  const duration = open ? readDurationMs(open.body.length) : 0;

  // Reader events for the writer's stats, once per screen per visit.
  const tracked = useRef(new Set<string>());
  const segLocked = seg ? seg.locked : undefined;
  useEffect(() => {
    if (story.isOwner) return;
    const once = (key: string, fire: () => void) => {
      if (tracked.current.has(key)) return;
      tracked.current.add(key);
      fire();
    };
    once('open', () => track({ event: 'story_open', storyId: story.id }));
    if (atEnd && total > 0) once('complete', () => track({ event: 'story_complete', storyId: story.id }));
    else if (segLocked === true) once('paywall', () => track({ event: 'paywall_view', storyId: story.id }));
    else if (segLocked === false) once(`seg:${index}`, () => track({ event: 'segment_view', storyId: story.id, segmentPosition: index }));
  }, [index, atEnd, segLocked, story.id, story.isOwner, total]);

  const go = (to: number) => setIndex(Math.max(0, Math.min(total, to)));
  const next = () => go(index + 1);
  const prev = () => go(atEnd ? total - 1 : index - 1);

  // ── Settings: reduced motion and the saved auto-advance choice ──
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    SecureStore.getItemAsync(AUTO_KEY)
      .then((v) => v && setAutoPref(v === 'on'))
      .catch(() => undefined);
    return () => sub.remove();
  }, []);
  const toggleAuto = () => {
    const on = !auto;
    setAutoPref(on);
    void SecureStore.setItemAsync(AUTO_KEY, on ? 'on' : 'off').catch(() => undefined);
  };

  // ── Prefetch the previous segment and the next few ──
  const inflight = useRef(new Set<number>());
  useEffect(() => {
    const want: number[] = [];
    for (let k = index - 1; k <= index + PREFETCH_AHEAD; k++) if (k >= 0 && k < total && !segs[k]) want.push(k);
    if (!want.length) return;
    const first = want[0]!;
    const from = first < index ? Math.max(0, first - PAGE + 1) : first;
    if (inflight.current.has(from)) return;
    inflight.current.add(from);
    api.reader
      .segments(story.id, { from, limit: PAGE })
      .then((page) => {
        setLoadError(false);
        setSegs((cur) => {
          const out = { ...cur };
          page.items.forEach((s, k) => (out[from + k] = s));
          return out;
        });
      })
      .catch(() => setLoadError(true))
      .finally(() => inflight.current.delete(from));
  }, [index, segs, total, story.id, retry]);

  // ── Related stories for the end screen ──
  const wantRelated = index >= total - 2 && related === null;
  useEffect(() => {
    if (!wantRelated) return;
    let live = true;
    api.reader
      .related(story.id, 6)
      .then((r) => live && setRelated(r.items))
      .catch(() => live && setRelated([]));
    return () => {
      live = false;
    };
  }, [wantRelated, story.id]);

  // ── Auto-advance: the current bar fills on the native thread, then we move on ──
  const fill = useRef(new Animated.Value(0)).current;
  const elapsed = useRef({ index: -1, frac: 0 });
  const nextRef = useRef(next);
  useLayoutEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    if (elapsed.current.index !== index) {
      elapsed.current = { index, frac: 0 };
      fill.setValue(0);
    }
    if (!running) return;
    const from = elapsed.current.frac;
    const anim = Animated.timing(fill, {
      toValue: 1,
      duration: Math.max(0, duration * (1 - from)),
      easing: Easing.linear,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) {
        elapsed.current = { index: -1, frac: 0 };
        nextRef.current();
      }
    });
    return () => {
      anim.stop();
      fill.stopAnimation((v) => {
        if (elapsed.current.index === index) elapsed.current.frac = v;
      });
    };
  }, [index, running, duration, fill]);

  // ── Reading progress: debounced, flushed when the app goes to the background or the reader closes ──
  const pending = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useRef(() => {
    clearTimeout(saveTimer.current);
    const segmentId = pending.current;
    if (!segmentId) return;
    pending.current = null;
    api.reader.saveProgress({ storyId: story.id, segmentId }).catch(() => {
      pending.current ??= segmentId;
    });
  });
  const segId = seg?.id;
  useEffect(() => {
    if (!signedIn || !segId) return;
    pending.current = segId;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flush.current(), SAVE_DEBOUNCE_MS);
  }, [segId, signedIn]);
  useEffect(() => {
    const f = flush.current;
    const sub = AppState.addEventListener('change', (s) => {
      setBackground(s !== 'active');
      if (s !== 'active') f();
      else
        setSegs((cur) =>
          Object.values(cur).some((x) => x.locked)
            ? Object.fromEntries(Object.entries(cur).filter(([, x]) => !x.locked))
            : cur,
        );
    });
    return () => {
      sub.remove();
      f();
    };
  }, []);

  // ── Touch: tap left third = back, elsewhere = forward, swipe, press and hold = pause ──
  const touch = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const holding = useRef(false);
  const onTouchStart = (e: { nativeEvent: { pageX: number; pageY: number } }) => {
    holding.current = false;
    touch.current = {
      x: e.nativeEvent.pageX,
      y: e.nativeEvent.pageY,
      timer: setTimeout(() => {
        holding.current = true;
        setHeld(true);
      }, HOLD_MS),
    };
  };
  const onTouchEnd = (e: { nativeEvent: { pageX: number; pageY: number } }) => {
    const t = touch.current;
    touch.current = null;
    if (t) clearTimeout(t.timer);
    if (holding.current) {
      holding.current = false;
      setHeld(false);
      return;
    }
    if (!t) return;
    const dx = e.nativeEvent.pageX - t.x;
    const dy = e.nativeEvent.pageY - t.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : prev();
    if (Math.abs(dy) > 10 || Math.abs(dx) > 10) return; // scrolling a long segment
    if (e.nativeEvent.pageX < width / 3) prev();
    else next();
  };
  const onTouchCancel = () => {
    if (touch.current) clearTimeout(touch.current.timer);
    touch.current = null;
    if (holding.current) {
      holding.current = false;
      setHeld(false);
    }
  };

  const manyBars = total > MAX_BARS;

  return (
    <View style={[styles.screen, { backgroundColor: colors.night }]}>
      <StatusBar style="light" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: story.coverColor, opacity: 0.3, height: '35%' }]} />
      <SafeAreaView style={{ flex: 1 }}>
        {/* Progress bars */}
        <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {manyBars ? (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${(Math.min(index + 1, total) / total) * 100}%` }]} />
            </View>
          ) : (
            Array.from({ length: total }, (_, k) => (
              <View key={k} style={styles.bar}>
                {k < index ? (
                  <View style={[styles.barFill, { width: '100%' }]} />
                ) : k === index && !reducedMotion ? (
                  <Animated.View style={[styles.barFill, { width: '100%', transformOrigin: 'left', transform: [{ scaleX: fill }] }]} />
                ) : null}
              </View>
            ))
          )}
        </View>

        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.avatar, { backgroundColor: story.coverColor }]} />
          <Pressable
            style={{ flex: 1 }}
            accessibilityRole="link"
            accessibilityLabel={`${story.creator.displayName}, open profile`}
            onPress={() => router.push(`/u/${story.creator.username}`)}
          >
            <Text numberOfLines={1} style={styles.creator}>
              {story.creator.displayName}
            </Text>
            <Text numberOfLines={1} style={styles.title}>
              {story.title || 'Untitled'}
            </Text>
          </Pressable>
          {!story.isOwner && <FollowButton creatorId={story.creator.id} initial={following} signedIn={signedIn} tone="dark" compact />}
          {story.isOwner && <HeaderButton label="Edit" onPress={() => router.push(`/studio/${story.id}`)} />}
          <HeaderButton label={`Auto ${auto ? 'on' : 'off'}`} onPress={toggleAuto} selected={auto} hint="Moves to the next segment automatically" />
          {!atEnd && <HeaderButton label={paused ? '▶' : 'II'} a11y={paused ? 'Resume' : 'Pause'} onPress={() => setPaused((p) => !p)} />}
          <HeaderButton label="✕" a11y="Close reader" onPress={close} />
        </View>

        {story.status !== 'published' && (
          <Text style={styles.notice}>
            {story.status === 'hidden' ? 'Hidden by moderators' : 'Not published'}: only you can see this
          </Text>
        )}

        {atEnd ? (
          <>
            <EndScreen
              story={story}
              related={related}
              signedIn={signedIn}
              onAgain={() => go(0)}
              onTip={story.isOwner ? undefined : () => (signedIn ? setTipping(true) : router.push('/login'))}
            />
            <View style={[styles.footer, { justifyContent: 'flex-end', paddingRight: 4 }]}>{actions}</View>
          </>
        ) : (
          <>
            <View
              style={{ flex: 1 }}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              onTouchCancel={onTouchCancel}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={open ? open.body : seg ? 'Locked segment' : 'Loading'}
              accessibilityValue={{ text: `Segment ${index + 1} of ${total}` }}
              accessibilityHint="Swipe up or down to move between segments"
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? next() : prev())}
            >
              <ScrollView contentContainerStyle={styles.segWrap}>
                {open ? (
                  <View key={open.id} style={{ gap: 16 }}>
                    {open.imageUrl && (
                      <Image source={{ uri: open.imageUrl }} accessibilityIgnoresInvertColors style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 16 }} resizeMode="contain" />
                    )}
                    <Text style={styles.segment} accessibilityLiveRegion="polite">
                      {open.body}
                    </Text>
                  </View>
                ) : seg ? (
                  <Paywall
                    storyId={story.id}
                    priceMinor={story.priceMinor ?? '0'}
                    currency={story.currency}
                    lockedCount={total - story.freeSegments}
                    writer={story.creator.displayName}
                    signedIn={signedIn}
                  />
                ) : loadError ? (
                  <View style={{ alignItems: 'center', gap: 12 }}>
                    <Text style={styles.body}>This part of the story did not load.</Text>
                    <LightButton label="Try again" onPress={() => setRetry((r) => r + 1)} />
                  </View>
                ) : (
                  <ActivityIndicator color={colors.ember} />
                )}
              </ScrollView>
            </View>
            {open?.linkUrl && (
              <View style={{ alignItems: 'center', paddingBottom: 6 }}>
                <LightButton label="Open link ↗" onPress={() => void Linking.openURL(open.linkUrl!)} />
              </View>
            )}
            <View style={[styles.footer, { paddingRight: 4 }]}>
              <Text style={styles.counter}>
                {index + 1} of {total}
                {paused || held ? ' · Paused' : ''}
              </Text>
              {actions}
            </View>
          </>
        )}
      </SafeAreaView>
      {sheet?.kind === 'comments' && (
        <CommentsModal
          storyId={story.id}
          signedIn={signedIn}
          onClose={() => setSheet(null)}
          onCountChange={(d) => engagement && setEngagement({ ...engagement, commentsCount: Math.max(0, engagement.commentsCount + d) })}
        />
      )}
      {tipping && (
        <TipModal creatorId={story.creator.id} creatorName={story.creator.displayName} storyId={story.id} onClose={() => setTipping(false)} />
      )}
      {sheet?.kind === 'report' && <ReportModal target={sheet.target} id={sheet.id} label={sheet.label} onClose={() => setSheet(null)} />}
    </View>
  );
}

function EndScreen({
  story,
  related,
  signedIn,
  onAgain,
  onTip,
}: {
  story: ReaderStory;
  related: StoryCard[] | null;
  signedIn: boolean;
  onAgain: () => void;
  onTip?: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
      <View>
        <Text style={styles.eyebrow}>The end</Text>
        <Text style={styles.endTitle}>{story.title || 'Untitled'}</Text>
        <Text style={[styles.title, { fontSize: 14 }]}>by {story.creator.displayName}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <LightButton label="Read again" onPress={onAgain} />
        <LightButton label="More stories" outline onPress={() => router.replace('/')} />
        {onTip && <LightButton label={`Tip ${story.creator.displayName}`} outline onPress={onTip} />}
      </View>
      {!signedIn && (
        <View style={styles.prompt}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>Keep your place in every story</Text>
          <Text style={{ fontFamily: fonts.regular, fontSize: 13, color: colors.body, marginTop: 4 }}>
            A free account saves where you stopped, on any device.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Pressable accessibilityRole="button" onPress={() => router.push('/signup')} style={styles.promptBtn}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.surface }}>Create account</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={[styles.promptBtn, { backgroundColor: 'transparent' }]}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.ink }}>Sign in</Text>
            </Pressable>
          </View>
        </View>
      )}
      <View style={{ gap: 10 }}>
        <Text style={[styles.creator, { fontSize: 15 }]}>Read next</Text>
        {related === null ? (
          <ActivityIndicator color={colors.ember} />
        ) : related.length ? (
          related.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="link"
              onPress={() => router.replace(`/s/${s.slug ?? s.id}`)}
              style={({ pressed }) => [styles.relatedRow, pressed && { opacity: 0.8 }]}
            >
              <View style={[styles.relatedCover, { backgroundColor: s.coverColor }]} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={styles.creator}>
                  {s.title || 'Untitled'}
                </Text>
                <Text numberOfLines={1} style={styles.title}>
                  {s.creator.displayName} · {s.segmentCount} screens
                </Text>
              </View>
            </Pressable>
          ))
        ) : (
          <Text style={styles.title}>No other stories yet.</Text>
        )}
      </View>
    </ScrollView>
  );
}

function HeaderButton({
  label,
  a11y,
  hint,
  selected,
  onPress,
}: {
  label: string;
  a11y?: string;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityHint={hint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.headerBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.12)' }]}
    >
      <Text style={styles.headerBtnText}>{label}</Text>
    </Pressable>
  );
}

function LightButton({ label, onPress, outline }: { label: string; onPress: () => void; outline?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.lightBtn,
        outline && { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={[styles.lightBtnText, outline && { color: colors.surface }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.surface },
  bars: { flexDirection: 'row', gap: 3, paddingHorizontal: 12, paddingTop: 8 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: colors.ember },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.ember },
  creator: { fontFamily: fonts.bold, fontSize: 14, color: colors.surface },
  title: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  headerBtn: { minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  headerBtnText: { fontFamily: fonts.bold, fontSize: 13, color: colors.surface },
  notice: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.surface,
  },
  segWrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 },
  // PRD: Lato 24/36 on phones.
  segment: { fontFamily: fonts.regular, fontSize: 24, lineHeight: 36, color: colors.surface },
  footer: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  counter: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.6)' },
  lightBtn: { height: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  lightBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  eyebrow: { fontFamily: fonts.bold, fontSize: 13, letterSpacing: 1.3, textTransform: 'uppercase', color: colors.ember },
  endTitle: { fontFamily: fonts.black, fontSize: 26, lineHeight: 31, color: colors.surface, marginTop: 4 },
  prompt: { backgroundColor: colors.emberSoft, borderRadius: 14, padding: 16 },
  promptBtn: { height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: colors.ink, justifyContent: 'center' },
  relatedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)' },
  relatedCover: { width: 44, height: 56, borderRadius: 8 },
});
