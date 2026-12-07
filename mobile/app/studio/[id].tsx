import type { CategoryResponse, StudioStoryDetail } from '@pods/contracts';
import { joinSegments, mergeSegments, SEGMENT_MAX_CHARS } from '@pods/segmenter';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PricingPanel } from '@/components/pricing-panel';
import { StoryPreview } from '@/components/story-preview';
import { Button, Card, useUi } from '@/components/ui';
import { api, SITE_URL } from '@/lib/api';
import { pickAndUpload } from '@/lib/images';
import { errorText, newKey, type Seg, useStoryDraft } from '@/lib/story-draft';
import { coverColors, fonts, radius, useColors } from '@/theme';

/** /studio/new or /studio/<id>: loads the story, then hands it to the editor. */
export default function EditStoryScreen() {
  const colors = useColors();
  const s = useUi();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const [story, setStory] = useState<StudioStoryDetail | null>(null);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void api.categories.list().then((r) => setCategories(r.items), () => undefined);
    if (!isNew && id) api.studio.story(id).then(setStory, (e: unknown) => setLoadError(errorText(e)));
  }, [id, isNew]);

  if (loadError) {
    return (
      <SafeAreaView style={[s.screen, { padding: 16, gap: 16 }]}>
        <Text style={s.body}>{loadError}</Text>
        <Button label="Back" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }
  if (!isNew && !story) {
    return (
      <SafeAreaView style={[s.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.ink} />
      </SafeAreaView>
    );
  }
  return <Editor initial={isNew ? null : story} categories={categories} />;
}

function Editor({ initial, categories }: { initial: StudioStoryDetail | null; categories: CategoryResponse[] }) {
  const colors = useColors();
  const s = useUi();
  const d = useStoryDraft(initial);
  const [mode, setMode] = useState<'compose' | 'segments'>(initial?.segments.length ? 'segments' : 'compose');
  const [text, setText] = useState(() => joinSegments((initial?.segments ?? []).map((x) => x.body)));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const bodies = useMemo(() => d.segs.map((x) => x.body).filter((b) => b.trim()), [d.segs]);
  const live = d.status === 'published' || d.status === 'scheduled';

  const act = async (run: (id: string) => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      if (!(await d.flush())) return;
      const id = d.storyId;
      if (!id) {
        d.setError('Write something first.');
        return;
      }
      setNotice(await run(id));
    } catch (e) {
      d.setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  const scheduleAt = (at: Date) =>
    act(async (id) => {
      const st = await api.stories.schedule(id, at);
      d.applyStory(st);
      return `Scheduled for ${fmt(st.scheduledAt!)}.`;
    });

  const pickSchedule = () => {
    const inHour = new Date(Date.now() + 60 * 60 * 1000);
    const tomorrow = (h: number) => {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      t.setHours(h, 0, 0, 0);
      return t;
    };
    Alert.alert('Schedule', 'When should this story go live?', [
      { text: 'In 1 hour', onPress: () => void scheduleAt(inHour) },
      { text: 'Tomorrow 9:00', onPress: () => void scheduleAt(tomorrow(9)) },
      { text: 'Tomorrow 18:00', onPress: () => void scheduleAt(tomorrow(18)) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const confirmUnpublish = () =>
    Alert.alert(d.status === 'scheduled' ? 'Cancel schedule?' : 'Unpublish?', 'The story goes back to your drafts.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: d.status === 'scheduled' ? 'Cancel schedule' : 'Unpublish',
        style: 'destructive',
        onPress: () =>
          void act(async (id) => {
            d.applyStory(await api.stories.unpublish(id));
            return 'Moved back to drafts.';
          }),
      },
    ]);

  const confirmDelete = () =>
    Alert.alert('Delete story?', 'This cannot be undone.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          d.discard();
          if (d.storyId) {
            try {
              await api.stories.remove(d.storyId);
            } catch (e) {
              d.setError(errorText(e));
              return;
            }
          }
          router.back();
        },
      },
    ]);

  const setSeg = (key: string, patch: Partial<Seg>) =>
    d.changeSegs((prev) => prev.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const move = (i: number, dir: -1 | 1) =>
    d.changeSegs((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const merge = (i: number) =>
    d.changeSegs((prev) =>
      prev[i + 1] ? [...prev.slice(0, i), { ...prev[i]!, body: mergeSegments(prev[i]!.body, prev[i + 1]!.body) }, ...prev.slice(i + 2)] : prev,
    );
  const addAfter = (i: number) =>
    d.changeSegs((prev) => [...prev.slice(0, i + 1), { key: newKey(), body: '', linkUrl: null }, ...prev.slice(i + 1)]);
  const removeSeg = (i: number) => d.changeSegs((prev) => prev.filter((_, k) => k !== i));

  // ── Images ──
  const [uploading, setUploading] = useState<string | null>(null);
  const [cover, setCover] = useState<{ id: string | null; uri: string | null }>({ id: initial?.coverMediaId ?? null, uri: null });
  const segImage = async (key: string) => {
    setUploading(key);
    try {
      const picked = await pickAndUpload('segment');
      if (picked) setSeg(key, { mediaId: picked.id, imageUrl: picked.uri });
    } catch (e) {
      d.setError(errorText(e));
    }
    setUploading(null);
  };
  const coverImage = async (remove = false) => {
    setUploading('cover');
    try {
      if (!(await d.flush()) || !d.storyId) throw new Error('Add a title or some text first, so the draft can be saved.');
      if (remove) {
        await api.stories.update(d.storyId, { coverMediaId: null });
        setCover({ id: null, uri: null });
      } else {
        const picked = await pickAndUpload('cover', [3, 4]);
        if (picked) {
          await api.stories.update(d.storyId, { coverMediaId: picked.id });
          setCover({ id: picked.id, uri: picked.uri });
        }
      }
    } catch (e) {
      d.setError(e instanceof Error && !('status' in e) ? e.message : errorText(e));
    }
    setUploading(null);
  };

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase().replace(/\s+/g, '-').replace(/^#/, '');
    setTagDraft('');
    if (t.length >= 2 && t.length <= 30 && /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(t) && !d.meta.tags.includes(t) && d.meta.tags.length < 5) {
      d.changeMeta({ tags: [...d.meta.tags, t] });
    }
  };

  const saveLabel =
    d.save === 'saving' ? 'Saving…' : d.save === 'dirty' ? 'Unsaved' : d.save === 'error' ? 'Not saved' : d.storyId ? 'Saved' : '';

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Top bar */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={10}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>‹ Stories</Text>
          </Pressable>
          <Text style={[s.muted, d.save === 'error' && { color: colors.emberText, fontFamily: fonts.bold }]}>{saveLabel}</Text>
          <Pressable accessibilityRole="button" onPress={() => setPreview(true)} hitSlop={10}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.emberText }}>Preview</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14 }} keyboardShouldPersistTaps="handled">
          {d.error && (
            <Pressable onPress={() => void d.flush()} style={{ backgroundColor: colors.emberSoft, borderRadius: 12, padding: 12 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.emberDeep }}>{d.error}</Text>
              {d.save === 'error' && <Text style={{ fontFamily: fonts.regular, fontSize: 13, color: colors.emberDeep }}>Tap to retry</Text>}
            </Pressable>
          )}
          {notice && (
            <View style={{ backgroundColor: colors.successSoft, borderRadius: 12, padding: 12 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.success }}>{notice}</Text>
            </View>
          )}

          <TextInput
            value={d.meta.title}
            onChangeText={(title) => d.changeMeta({ title })}
            placeholder="Story title"
            placeholderTextColor="#B9B5AE"
            maxLength={120}
            accessibilityLabel="Title"
            style={{ fontFamily: fonts.black, fontSize: 28, color: colors.ink }}
          />

          {/* Mode switch */}
          <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 999, borderWidth: 1, borderColor: colors.line, padding: 4, alignSelf: 'flex-start' }}>
            {(
              [
                ['compose', 'One text'],
                ['segments', `Segments (${bodies.length})`],
              ] as const
            ).map(([m, label]) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                onPress={() => {
                  if (m === 'compose') setText(joinSegments(bodies));
                  setMode(m);
                }}
                style={{ paddingHorizontal: 16, height: 34, justifyContent: 'center', borderRadius: 999, backgroundColor: mode === m ? colors.ink : 'transparent' }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: mode === m ? colors.surface : colors.body }}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {mode === 'compose' ? (
            <View style={{ gap: 8 }}>
              <Text style={s.muted}>Write or paste your story. Pods splits it at paragraphs and sentences as you type.</Text>
              <TextInput
                value={text}
                onChangeText={(t) => {
                  setText(t);
                  d.resplit(t);
                }}
                multiline
                textAlignVertical="top"
                placeholder="Once upon a time…"
                placeholderTextColor="#B9B5AE"
                accessibilityLabel="Story text"
                style={{
                  minHeight: 320,
                  backgroundColor: colors.surface,
                  borderRadius: radius.card,
                  borderWidth: 1,
                  borderColor: colors.line,
                  padding: 16,
                  fontFamily: fonts.regular,
                  fontSize: 17,
                  lineHeight: 26,
                  color: colors.ink,
                }}
              />
              <Text style={s.muted}>
                {text.length} characters → {bodies.length} segments
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {d.segs.map((sg, i) => {
                const over = sg.body.length > SEGMENT_MAX_CHARS;
                return (
                  <Card key={sg.key} style={{ gap: 8, padding: 14, borderColor: over ? colors.emberText : colors.line }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={s.label}>Segment {i + 1}</Text>
                      <Text style={[s.muted, over && { color: colors.emberText, fontFamily: fonts.bold }]}>
                        {sg.body.length}/{SEGMENT_MAX_CHARS}
                      </Text>
                    </View>
                    <TextInput
                      value={sg.body}
                      onChangeText={(body) => setSeg(sg.key, { body })}
                      multiline
                      textAlignVertical="top"
                      accessibilityLabel={`Segment ${i + 1} text`}
                      style={{ minHeight: 70, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.ink }}
                    />
                    {sg.mediaId ? (
                      sg.imageUrl ? (
                        <Image source={{ uri: sg.imageUrl }} accessibilityLabel={`Segment ${i + 1} image`} style={{ width: '100%', height: 180, borderRadius: 12 }} resizeMode="cover" />
                      ) : (
                        <Text style={s.muted}>Image attached</Text>
                      )
                    ) : null}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {sg.mediaId ? (
                        <Chip label="Remove image" onPress={() => setSeg(sg.key, { mediaId: null, imageUrl: null })} />
                      ) : (
                        <Chip label={uploading === sg.key ? 'Uploading…' : 'Add image'} onPress={() => void segImage(sg.key)} disabled={!!uploading} />
                      )}
                      <Chip label="↑" a11y="Move up" onPress={() => move(i, -1)} disabled={i === 0} />
                      <Chip label="↓" a11y="Move down" onPress={() => move(i, 1)} disabled={i === d.segs.length - 1} />
                      <Chip label="Merge next" onPress={() => merge(i)} disabled={i === d.segs.length - 1} />
                      <Chip label="Add below" onPress={() => addAfter(i)} />
                      <Chip label="Delete" danger onPress={() => removeSeg(i)} />
                    </View>
                  </Card>
                );
              })}
              <Button label="+ Add segment" variant="secondary" onPress={() => addAfter(d.segs.length - 1)} />
            </View>
          )}

          {/* Details */}
          <Card style={{ gap: 12 }}>
            <Text style={s.label}>Cover photo</Text>
            {(cover.uri || cover.id) && (
              <Image
                source={{ uri: cover.uri ?? api.mediaUrl(cover.id!) }}
                accessibilityLabel="Cover"
                style={{ width: 120, height: 160, borderRadius: 12, backgroundColor: colors.line }}
              />
            )}
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Chip label={uploading === 'cover' ? 'Uploading…' : cover.id ? 'Change photo' : 'Add a photo'} onPress={() => void coverImage()} disabled={!!uploading} />
              {cover.id && <Chip label="Remove" onPress={() => void coverImage(true)} disabled={!!uploading} />}
            </View>
            <Text style={s.label}>{cover.id ? 'Colour (behind the photo)' : 'Cover colour'}</Text>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              {coverColors.map((c) => {
                const on = d.meta.coverColor.toLowerCase() === c.toLowerCase();
                return (
                  <Pressable
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Cover ${c}`}
                    onPress={() => d.changeMeta({ coverColor: c })}
                    style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: on ? 3 : 0, borderColor: colors.ember }}
                  />
                );
              })}
            </View>
            <Text style={s.label}>Category</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  selected={d.meta.categoryId === c.id}
                  onPress={() => d.changeMeta({ categoryId: d.meta.categoryId === c.id ? null : c.id })}
                />
              ))}
            </View>
            <Text style={s.label}>Tags ({d.meta.tags.length}/5)</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {d.meta.tags.map((t) => (
                <Chip key={t} label={`#${t}  ×`} a11y={`Remove tag ${t}`} onPress={() => d.changeMeta({ tags: d.meta.tags.filter((x) => x !== t) })} />
              ))}
            </View>
            {d.meta.tags.length < 5 && (
              <TextInput
                value={tagDraft}
                onChangeText={setTagDraft}
                onSubmitEditing={addTag}
                onBlur={addTag}
                placeholder="Add a tag"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                autoCapitalize="none"
                style={s.input}
              />
            )}
          </Card>

          <PricingPanel storyId={d.storyId} initial={initial?.pricing} segmentCount={bodies.length} />

          {/* Publish */}
          <Card style={{ gap: 10 }}>
            <Text style={s.label}>Publish</Text>
            <Text style={s.muted}>
              {d.status === 'published' && d.publishedAt
                ? `Live since ${fmt(d.publishedAt)}. Edits go live as they save.`
                : d.status === 'scheduled' && d.scheduledAt
                  ? `Goes live ${fmt(d.scheduledAt)}.`
                  : d.status === 'hidden'
                    ? 'Hidden by moderators.'
                    : 'Only you can see this draft.'}
            </Text>
            {d.status !== 'hidden' && (
              <>
                {d.status !== 'published' && (
                  <Button
                    label={busy ? 'Working…' : 'Publish now'}
                    variant="ember"
                    disabled={busy}
                    onPress={() =>
                      void act(async (id) => {
                        d.applyStory(await api.stories.publish(id));
                        return 'Published.';
                      })
                    }
                  />
                )}
                {d.status !== 'published' && (
                  <Button label={d.status === 'scheduled' ? 'Change time' : 'Schedule…'} variant="secondary" disabled={busy} onPress={pickSchedule} />
                )}
                {d.storyId && (
                  <Button
                    label={d.status === 'published' ? 'Open in reader' : 'Preview in reader'}
                    variant="secondary"
                    disabled={busy}
                    onPress={() =>
                      void d.flush().then(() => router.push(`/s/${d.status === 'published' && d.slug ? d.slug : d.storyId}`))
                    }
                  />
                )}
                {d.status === 'published' && d.slug && (
                  <Button
                    label="Share link"
                    variant="secondary"
                    onPress={() => void Share.share({ message: `${d.meta.title || 'A story on Pods'}
${SITE_URL}/s/${d.slug}` })}
                  />
                )}
                {live && (
                  <Button label={d.status === 'scheduled' ? 'Cancel schedule' : 'Unpublish'} variant="secondary" disabled={busy} onPress={confirmUnpublish} />
                )}
              </>
            )}
          </Card>

          <Pressable accessibilityRole="button" onPress={confirmDelete} style={{ paddingVertical: 8 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.emberText }}>{d.storyId ? 'Delete story' : 'Discard'}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <StoryPreview visible={preview} onClose={() => setPreview(false)} title={d.meta.title} coverColor={d.meta.coverColor} segments={bodies} />
    </SafeAreaView>
  );
}

function Chip({
  label,
  onPress,
  disabled,
  danger,
  selected,
  a11y,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  selected?: boolean;
  a11y?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ disabled, selected }}
      onPress={onPress}
      disabled={disabled}
      style={{
        minHeight: 34,
        minWidth: 34,
        paddingHorizontal: 12,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: danger ? colors.emberText : selected ? colors.ink : colors.lineStrong,
        backgroundColor: selected ? colors.ink : colors.surface,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: danger ? colors.emberText : selected ? colors.surface : colors.body }}>
        {label}
      </Text>
    </Pressable>
  );
}
