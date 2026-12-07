import { ApiError } from '@pods/api-client';
import { formatMoney, type PaymentResult } from '@pods/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

const POLL_MS = 1500;
const MAX_POLLS = 20;

/** Target of `pods://payments/return?reference=…`: waits for the payment to settle, then opens the story. */
export default function PaymentReturnScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { reference } = useLocalSearchParams<{ reference?: string }>();
  const { user, loading } = useAuth();
  const [state, setState] = useState<
    { kind: 'checking' } | { kind: 'done'; result: PaymentResult } | { kind: 'slow' } | { kind: 'error'; message: string }
  >({ kind: 'checking' });

  useEffect(() => {
    if (loading || !user || !reference) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (attempt: number) => {
      try {
        const result = await api.payments.result(reference);
        if (!live) return;
        if (result.status === 'initiated') {
          if (attempt >= MAX_POLLS) setState({ kind: 'slow' });
          else timer = setTimeout(() => void check(attempt + 1), POLL_MS);
          return;
        }
        if (result.status === 'succeeded' && result.kind === 'purchase' && result.story) {
          router.replace(`/s/${result.story.slug ?? result.story.id}`);
          return;
        }
        setState({ kind: 'done', result });
      } catch (e) {
        if (!live) return;
        setState({
          kind: 'error',
          message: e instanceof ApiError && e.status === 404 ? 'We could not find this payment.' : 'Could not check the payment. Try again.',
        });
      }
    };
    void check(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [reference, user, loading]);

  const body = (() => {
    if (!reference) return <Message title="Nothing to show" text="This link has no payment reference." />;
    if (loading) return <ActivityIndicator color={colors.ember} accessibilityLabel="Loading" />;
    if (!user)
      return (
        <Message title="Sign in to see your payment" text="Your payment is safe. Sign in to the account you paid with.">
          <Button label="Sign in" onPress={() => router.push('/login')} />
        </Message>
      );
    switch (state.kind) {
      case 'checking':
        return (
          <View style={{ alignItems: 'center', gap: 12 }}>
            <ActivityIndicator color={colors.ember} accessibilityLabel="Checking payment" />
            <Text style={styles.text}>Confirming your payment…</Text>
          </View>
        );
      case 'slow':
        return (
          <Message title="Still confirming" text="This is taking longer than usual. We will notify you when it goes through." />
        );
      case 'error':
        return <Message title="Something went wrong" text={state.message} />;
      case 'done': {
        const r = state.result;
        const amount = formatMoney(r.amountMinor, r.currency);
        if (r.status === 'succeeded')
          return (
            <Message title="Thank you!" text={`You sent ${r.creator.displayName} a ${amount} tip.`}>
              {r.story && <Button label="Back to the story" onPress={() => router.replace(`/s/${r.story!.slug ?? r.story!.id}`)} />}
            </Message>
          );
        return (
          <Message title="Payment not completed" text={`Your ${amount} payment did not go through. You have not been charged.`}>
            {r.story && <Button label="Back to the story" onPress={() => router.replace(`/s/${r.story!.slug ?? r.story!.id}`)} />}
          </Message>
        );
      }
    }
  })();

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.center}>{body}</View>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.home}>
        <Text style={[styles.text, { fontFamily: fonts.bold }]}>Go to Home</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.text, { textAlign: 'center' }]}>{text}</Text>
      {children}
    </View>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.surface }}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.ink },
  text: { fontFamily: fonts.regular, fontSize: 15, color: colors.body },
  button: { height: 48, borderRadius: 24, paddingHorizontal: 24, backgroundColor: colors.ink, justifyContent: 'center', marginTop: 4 },
  home: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, marginBottom: 8 },
});
