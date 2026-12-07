import { ApiError } from '@pods/api-client';
import {
  formatMoney,
  nairaToMinor,
  STORY_PRICE_MAX_MINOR,
  STORY_PRICE_MIN_MINOR,
  StoryPricingInput,
  type StoryAccess,
  type StoryPricing,
} from '@pods/contracts';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { fonts, useColors } from '@/theme';

const OPTIONS: { key: StoryAccess; label: string; hint: string }[] = [
  { key: 'free', label: 'Free', hint: 'Anyone can read every segment.' },
  { key: 'preview', label: 'Free preview, then paid', hint: 'Readers see the first segments, then unlock the rest.' },
  { key: 'paid', label: 'Paid', hint: 'Readers unlock the whole story.' },
];

const toNaira = (minor: string | null) => (minor ? (Number(BigInt(minor)) / 100).toString() : '');

/** Story pricing, saved with its own button so a half-typed price never reaches readers. */
export function PricingPanel({
  storyId,
  initial,
  segmentCount,
}: {
  storyId: string | null;
  initial: StoryPricing | undefined;
  segmentCount: number;
}) {
  const colors = useColors();
  const s = useUi();
  const [saved, setSaved] = useState<StoryPricing | undefined>(initial);
  const [access, setAccess] = useState<StoryAccess>(initial?.access ?? 'free');
  const [price, setPrice] = useState(toNaira(initial?.priceMinor ?? null) || '200');
  const [free, setFree] = useState(String(initial?.access === 'preview' ? initial.freeSegments : Math.min(3, Math.max(1, segmentCount - 1))));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const priceMinor = nairaToMinor(price);
  const candidate =
    access === 'free'
      ? { access }
      : access === 'paid'
        ? { access, priceMinor: priceMinor ?? '' }
        : { access, priceMinor: priceMinor ?? '', freeSegments: Number(free) };
  const parsed = StoryPricingInput.safeParse(candidate);
  const tooMuchFree = access === 'preview' && segmentCount > 0 && Number(free) >= segmentCount;
  const changed =
    !saved ||
    saved.access !== access ||
    (access !== 'free' && saved.priceMinor !== priceMinor) ||
    (access === 'preview' && saved.freeSegments !== Number(free));

  const submit = async () => {
    if (!storyId || !parsed.success) return;
    setBusy(true);
    setMessage(null);
    try {
      const story = await api.stories.update(storyId, { pricing: parsed.data });
      setSaved(story.pricing);
      setMessage({ ok: true, text: 'Pricing saved' });
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : 'Pricing was not saved.',
      });
    } finally {
      setBusy(false);
    }
  };

  const error = (text: string) => <Text style={[s.muted, { color: colors.emberText, fontFamily: fonts.bold }]}>{text}</Text>;

  return (
    <Card style={{ gap: 10 }}>
      <Text style={s.label} accessibilityRole="header">
        Pricing
      </Text>
      <View accessibilityRole="radiogroup">
        {OPTIONS.map((o) => {
          const on = access === o.key;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setAccess(o.key)}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8 }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  marginTop: 1,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: on ? colors.ember : colors.lineStrong,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ember }} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.ink }}>{o.label}</Text>
                <Text style={s.muted}>{o.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {access !== 'free' && (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.label}>Price (₦)</Text>
            <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" accessibilityLabel="Price in naira" style={s.input} />
          </View>
          {access === 'preview' && (
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={s.label}>Free segments</Text>
              <TextInput value={free} onChangeText={setFree} keyboardType="number-pad" accessibilityLabel="Free segments" style={s.input} />
            </View>
          )}
        </View>
      )}

      {access !== 'free' && (
        <Text style={s.muted}>
          {formatMoney(STORY_PRICE_MIN_MINOR.toString())} to {formatMoney(STORY_PRICE_MAX_MINOR.toString())}. You keep 80% after the payment
          provider&apos;s fee; earnings are available to withdraw 3 days after each sale.
        </Text>
      )}
      {!parsed.success && error(parsed.error.issues[0]?.message ?? 'Check the pricing.')}
      {tooMuchFree && error(`The story has ${segmentCount} segments. Keep the free preview shorter than that.`)}
      {message && (
        <Text accessibilityRole="alert" style={[s.muted, { fontFamily: fonts.bold, color: message.ok ? colors.success : colors.emberText }]}>
          {message.text}
        </Text>
      )}
      <Button
        label={busy ? 'Saving…' : 'Save pricing'}
        variant="secondary"
        disabled={!storyId || !parsed.success || tooMuchFree || !changed || busy}
        onPress={() => void submit()}
      />
      {!storyId && <Text style={s.muted}>Start writing first; pricing is saved with the draft.</Text>}
    </Card>
  );
}
