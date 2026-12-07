import { ApiError } from '@pods/api-client';
import {
  formatMoney,
  nairaToMinor,
  TIP_MAX_MINOR,
  TIP_MESSAGE_MAX,
  TIP_MIN_MINOR,
  TIP_PRESETS_MINOR,
  type CheckoutCreate,
} from '@pods/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { fonts, nightColors, type Palette, useColors, useStyles } from '@/theme';

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : fallback;

/**
 * Starts a checkout and opens the payment page in the system browser.
 * The return page sends the reader back to `pods://payments/return`.
 */
export async function openCheckout(body: CheckoutCreate): Promise<string | null> {
  try {
    const { authorizationUrl } = await api.checkout({ ...body, returnTo: 'app' });
    await Linking.openURL(authorizationUrl);
    return null;
  } catch (e) {
    return errorText(e, 'Payment could not start. Try again.');
  }
}

/** Shown in place of a locked segment. Locked text never reaches the device. */
export function Paywall({
  storyId,
  priceMinor,
  currency,
  lockedCount,
  writer,
  signedIn,
}: {
  storyId: string;
  priceMinor: string;
  currency: string;
  lockedCount: number;
  writer: string;
  signedIn: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = formatMoney(priceMinor, currency);

  const unlock = async () => {
    setBusy(true);
    setError(await openCheckout({ kind: 'purchase', storyId }));
    setBusy(false);
  };

  return (
    <View style={styles.paywall}>
      <View style={styles.lock} importantForAccessibility="no">
        <Text style={{ fontSize: 24 }}>🔒</Text>
      </View>
      <View style={{ alignItems: 'center' }}>
        <Text style={styles.payTitle} accessibilityRole="header">
          Keep reading
        </Text>
        <Text style={styles.payBody}>
          {lockedCount} more {lockedCount === 1 ? 'segment' : 'segments'} from {writer}. Pay once, read any time.
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => (signedIn ? void unlock() : router.push('/login'))}
        style={({ pressed }) => [styles.unlock, (busy || pressed) && { opacity: 0.7 }]}
      >
        <Text style={styles.unlockText}>{busy ? 'Opening checkout…' : signedIn ? `Unlock for ${price}` : `Sign in to unlock for ${price}`}</Text>
      </Pressable>
      {signedIn && <Text style={styles.payNote}>Checkout opens in your browser, then brings you back here.</Text>}
      {error && (
        <Text accessibilityRole="alert" style={[styles.payNote, { color: colors.ember, fontFamily: fonts.bold }]}>
          {error}
        </Text>
      )}
    </View>
  );
}

/** Pick an amount and an optional message, then pay on the checkout page. */
export function TipModal({
  creatorId,
  creatorName,
  storyId,
  onClose,
}: {
  creatorId: string;
  creatorName: string;
  storyId?: string;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [amount, setAmount] = useState<string>(TIP_PRESETS_MINOR[1]);
  const [custom, setCustom] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = custom ? nairaToMinor(custom) : amount;
  const valid = !!chosen && BigInt(chosen) >= TIP_MIN_MINOR && BigInt(chosen) <= TIP_MAX_MINOR;
  const range = `${formatMoney(TIP_MIN_MINOR.toString())} to ${formatMoney(TIP_MAX_MINOR.toString())}`;

  const send = async () => {
    if (!valid || !chosen) return;
    setBusy(true);
    const problem = await openCheckout({ kind: 'tip', creatorId, storyId, amountMinor: chosen, message: message.trim() || undefined });
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={['top', 'bottom']}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            Tip {creatorName}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close} hitSlop={8}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 20, color: colors.ink }}>✕</Text>
          </Pressable>
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 8 }}>
              <Text style={styles.label}>Choose an amount</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {TIP_PRESETS_MINOR.map((m) => {
                  const on = !custom && amount === m;
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      onPress={() => {
                        setAmount(m);
                        setCustom('');
                      }}
                      style={[styles.preset, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}
                    >
                      <Text style={[styles.presetText, on && { color: colors.surface }]}>{formatMoney(m)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Or another amount (₦)</Text>
              <TextInput
                value={custom}
                onChangeText={setCustom}
                keyboardType="decimal-pad"
                placeholder={range}
                placeholderTextColor={colors.muted}
                accessibilityLabel="Another amount in naira"
                style={styles.input}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Message (optional)</Text>
              <TextInput
                value={message}
                onChangeText={setMessage}
                maxLength={TIP_MESSAGE_MAX}
                placeholder="Say thanks"
                placeholderTextColor={colors.muted}
                accessibilityLabel="Message, optional"
                style={styles.input}
              />
            </View>
            {!!custom && !valid && <Text style={[styles.note, { color: colors.ember }]}>Tips can be {range}.</Text>}
            {error && (
              <Text accessibilityRole="alert" style={[styles.note, { color: colors.ember, fontFamily: fonts.bold }]}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !valid || busy }}
              disabled={!valid || busy}
              onPress={() => void send()}
              style={[styles.send, (!valid || busy) && { opacity: 0.4 }]}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.surface }}>
                {busy ? 'Opening checkout…' : valid && chosen ? `Send ${formatMoney(chosen)}` : 'Send tip'}
              </Text>
            </Pressable>
            <Text style={styles.note}>You pay on a secure checkout page in your browser. {creatorName} sees your name and message.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  paywall: { alignItems: 'center', gap: 16 },
  lock: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  payTitle: { fontFamily: fonts.black, fontSize: 22, color: nightColors.surface },
  payBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.7)', textAlign: 'center', marginTop: 4 },
  unlock: { height: 48, borderRadius: 24, paddingHorizontal: 24, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center' },
  unlockText: { fontFamily: fonts.bold, fontSize: 15, color: nightColors.ink },
  payNote: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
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
  label: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  preset: { height: 44, borderRadius: 22, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  presetText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.ground,
    paddingHorizontal: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  note: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  send: { height: 48, alignSelf: 'flex-start', borderRadius: 24, paddingHorizontal: 24, backgroundColor: colors.ink, justifyContent: 'center' },
});
