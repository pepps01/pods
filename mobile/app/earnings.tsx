import { ApiError } from '@pods/api-client';
import {
  AccountNumber,
  formatMoney,
  MAX_WITHDRAWAL_MINOR,
  nairaToMinor,
  type Bank,
  type EarningsSummary,
  type EarningsTransaction,
  type PayoutAccount,
  type ResolvedAccount,
  type StoryEarnings,
  type Withdrawal,
} from '@pods/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : fallback;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

const TX_LABEL: Record<EarningsTransaction['type'], string> = {
  sale: 'Story unlock',
  tip: 'Tip',
  withdrawal: 'Withdrawal',
  withdrawal_returned: 'Withdrawal returned',
  refund: 'Refund',
};
const withdrawalLook = (colors: Palette): Record<Withdrawal['status'], { label: string; bg: string; fg: string }> => ({
  requested: { label: 'Requested', bg: colors.chip, fg: colors.body },
  processing: { label: 'On its way', bg: colors.warningSoft, fg: colors.warning },
  paid: { label: 'Paid', bg: colors.successSoft, fg: colors.success },
  failed: { label: 'Failed', bg: colors.emberSoft, fg: colors.emberDeep },
});

type Data = {
  summary: EarningsSummary;
  stories: StoryEarnings[];
  activity: EarningsTransaction[];
  withdrawals: Withdrawal[];
  account: PayoutAccount | null;
};

/** The creator's earnings: balances, withdraw, bank account, per-story totals and activity. */
export default function EarningsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const { user } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);

  const load = useCallback(async () => {
    try {
      const [summary, stories, activity, withdrawals, account] = await Promise.all([
        api.earnings.summary(),
        api.earnings.stories(),
        api.earnings.transactions(),
        api.earnings.withdrawals(),
        api.earnings.account(),
      ]);
      setData({ summary, stories: stories.items, activity: activity.items, withdrawals: withdrawals.items, account: account.account });
      setError(null);
    } catch {
      setError('Could not load your earnings. Pull to retry.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user) void load();
    }, [user, load]),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/create'));

  if (!user || user.role === 'reader') {
    return (
      <SafeAreaView style={s.screen}>
        <View style={{ padding: 16, gap: 16 }}>
          <BackLink onPress={back} />
          <Text style={s.h1}>Earnings</Text>
          <Card>
            <Text style={s.body}>Earnings are for creator accounts.</Text>
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const m = (v: string) => formatMoney(v, data?.summary.currency);
  const inFlight = !!data?.withdrawals.some((w) => w.status === 'requested' || w.status === 'processing');

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14 }}
        keyboardShouldPersistTaps="handled"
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
        <BackLink onPress={back} />
        <Text style={s.h1}>Earnings</Text>
        {error && <Text style={{ fontFamily: fonts.bold, color: colors.emberText }}>{error}</Text>}
        {!data ? (
          !error && <ActivityIndicator color={colors.ink} />
        ) : (
          <>
            <Text style={s.muted}>
              You keep {100 - data.summary.platformFeeBps / 100}% of each unlock and tip, after the payment provider&apos;s fee. New earnings are
              pending for {data.summary.pendingDays} days.
            </Text>

            <View style={[styles.stat, { backgroundColor: colors.ink, borderColor: colors.ink }]}>
              <Text style={[styles.statLabel, { color: 'rgba(255,255,255,0.7)' }]}>Available</Text>
              <Text style={[styles.statValue, { color: colors.surface, fontSize: 32 }]}>{m(data.summary.availableMinor)}</Text>
              <Text style={[s.muted, { color: 'rgba(255,255,255,0.7)' }]}>Ready to withdraw</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Stat
                label="Pending"
                value={m(data.summary.pendingMinor)}
                note={data.summary.nextRelease ? `${m(data.summary.nextRelease.amountMinor)} clears ${day(data.summary.nextRelease.at)}` : 'Nothing waiting'}
              />
              <Stat label="On its way" value={m(data.summary.inTransitMinor)} note="To your bank" />
            </View>
            <Stat label="Earned so far" value={m(data.summary.lifetimeMinor)} note={`${m(data.summary.withdrawnMinor)} withdrawn`} />

            <WithdrawCard summary={data.summary} hasAccount={!!data.account} inFlight={inFlight} onDone={load} />

            <Card style={{ gap: 10 }}>
              <Text style={s.label}>Bank account</Text>
              {data.account ? (
                <>
                  <View>
                    <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.ink }}>{data.account.accountName}</Text>
                    <Text style={s.muted}>
                      {data.account.bankName} ••{data.account.accountLast4}
                    </Text>
                  </View>
                  <Button label="Change account" variant="secondary" onPress={() => setEditingAccount(true)} />
                </>
              ) : (
                <>
                  <Text style={s.muted}>Add the account you want to be paid into.</Text>
                  <Button label="Add bank account" onPress={() => setEditingAccount(true)} />
                </>
              )}
            </Card>

            <Text style={[s.label, { fontSize: 17, marginTop: 6 }]}>By story</Text>
            {data.stories.length === 0 ? (
              <Card>
                <Text style={s.muted}>No earnings yet. Set a price on a story in its editor, or share your profile so readers can tip you.</Text>
              </Card>
            ) : (
              data.stories.map((r) => (
                <Pressable
                  key={r.story.id}
                  accessibilityRole="link"
                  onPress={() => router.push(`/s/${r.story.slug ?? r.story.id}`)}
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
                >
                  <View style={{ width: 28, height: 36, borderRadius: 6, backgroundColor: r.story.coverColor }} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {r.story.title || 'Untitled'}
                    </Text>
                    <Text style={s.muted}>
                      {r.sales} {r.sales === 1 ? 'unlock' : 'unlocks'} · {r.tips} {r.tips === 1 ? 'tip' : 'tips'}
                    </Text>
                  </View>
                  <Text style={styles.amount}>{m(r.earnedMinor)}</Text>
                </Pressable>
              ))
            )}

            <Text style={[s.label, { fontSize: 17, marginTop: 6 }]}>Activity</Text>
            {data.activity.length === 0 ? (
              <Card>
                <Text style={s.muted}>Unlocks, tips and withdrawals will show here.</Text>
              </Card>
            ) : (
              data.activity.map((t) => (
                <View key={t.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {TX_LABEL[t.type]}
                      {t.story ? <Text style={{ fontFamily: fonts.regular, color: colors.body }}> · {t.story.title || 'Untitled'}</Text> : null}
                    </Text>
                    <Text style={s.muted}>
                      {when(t.createdAt)}
                      {t.from ? ` · from ${t.from}` : ''}
                      {t.pendingUntil ? ` · pending until ${day(t.pendingUntil)}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.amount, t.direction === 'in' && { color: colors.success }]}>
                    {t.direction === 'in' ? '+' : '−'}
                    {m(t.amountMinor)}
                  </Text>
                </View>
              ))
            )}

            <Text style={[s.label, { fontSize: 17, marginTop: 6 }]}>Withdrawals</Text>
            {data.withdrawals.length === 0 ? (
              <Card>
                <Text style={s.muted}>You have not withdrawn yet.</Text>
              </Card>
            ) : (
              data.withdrawals.map((w) => (
                <View key={w.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{m(w.amountMinor)}</Text>
                    <Text style={s.muted}>
                      {w.account.bankName} ••{w.account.accountLast4} · {when(w.createdAt)}
                    </Text>
                    {w.failureReason && (
                      <Text style={[s.muted, { color: colors.emberText }]}>{w.failureReason}. The money is back in your balance.</Text>
                    )}
                  </View>
                  <View style={{ backgroundColor: withdrawalLook(colors)[w.status].bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                    <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: withdrawalLook(colors)[w.status].fg }}>{withdrawalLook(colors)[w.status].label}</Text>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
      {editingAccount && (
        <AccountModal
          onClose={() => setEditingAccount(false)}
          onSaved={() => {
            setEditingAccount(false);
            void load();
          }}
        />
      )}
    </SafeAreaView>
  );
}

function BackLink({ onPress }: { onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.emberText }}>‹ Back</Text>
    </Pressable>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  const styles = useStyles(makeStyles);
  const s = useUi();
  return (
    <View style={[styles.stat, { flex: 1 }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {note && <Text style={s.muted}>{note}</Text>}
    </View>
  );
}

function WithdrawCard({
  summary,
  hasAccount,
  inFlight,
  onDone,
}: {
  summary: EarningsSummary;
  hasAccount: boolean;
  inFlight: boolean;
  onDone: () => Promise<void>;
}) {
  const colors = useColors();
  const s = useUi();
  const available = BigInt(summary.availableMinor);
  const min = BigInt(summary.minWithdrawalMinor);
  const max = available < MAX_WITHDRAWAL_MINOR ? available : MAX_WITHDRAWAL_MINOR;
  const [amount, setAmount] = useState(() => (max >= min ? (Number(max) / 100).toString() : ''));
  const [busy, setBusy] = useState(false);
  const minor = nairaToMinor(amount);
  const value = minor ? BigInt(minor) : null;
  const m = (v: bigint | string) => formatMoney(v.toString(), summary.currency);
  const problem = value === null ? 'Enter an amount' : value < min ? `The minimum is ${m(min)}` : value > max ? `You can withdraw up to ${m(max)}` : null;

  const blockedText = !hasAccount
    ? 'Add the bank account you want to be paid into first.'
    : inFlight
      ? 'A withdrawal is on its way. You can request another once it arrives.'
      : available < min
        ? `You can withdraw once you have ${m(min)} available.`
        : null;

  const send = async () => {
    if (!minor) return;
    setBusy(true);
    try {
      const w = await api.earnings.withdraw({ amountMinor: minor });
      Alert.alert(
        w.status === 'failed' ? 'Withdrawal failed' : 'Withdrawal requested',
        w.status === 'paid'
          ? `${m(w.amountMinor)} has been paid to your bank.`
          : w.status === 'failed'
            ? `${w.failureReason ?? 'The bank did not accept it'}. The money is back in your balance.`
            : `${m(w.amountMinor)} is on its way to your bank.`,
      );
      await onDone();
    } catch (e) {
      Alert.alert('Not sent', errorText(e, 'The withdrawal was not requested. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    minor &&
    Alert.alert('Withdraw?', `Send ${m(minor)} to your bank account.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Withdraw', onPress: () => void send() },
    ]);

  return (
    <Card style={{ gap: 10 }}>
      <Text style={s.label}>Withdraw</Text>
      {blockedText ? (
        <Text style={s.muted}>{blockedText}</Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              accessibilityLabel="Amount in naira"
              style={[s.input, { flex: 1 }]}
            />
            <Button label="All" variant="secondary" onPress={() => setAmount((Number(max) / 100).toString())} />
          </View>
          {problem && !!amount && <Text style={[s.muted, { color: colors.emberText, fontFamily: fonts.bold }]}>{problem}</Text>}
          <Button label={busy ? 'Sending…' : 'Withdraw'} disabled={!!problem || busy} onPress={() => void confirm()} />
          <Text style={s.muted}>Minimum {m(min)}. Pods pays the bank transfer fee.</Text>
        </>
      )}
    </Card>
  );
}

/** Choose a bank, enter the number, see the name on the account, then save. */
function AccountModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const s = useUi();
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [bank, setBank] = useState<Bank | null>(null);
  const [number, setNumber] = useState('');
  const [resolved, setResolved] = useState<ResolvedAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.earnings
      .banks()
      .then((b) => setBanks(b.items))
      .catch(() => setError('Could not load the list of banks. Close and try again.'));
  }, []);

  const filtered = useMemo(() => (banks ?? []).filter((b) => b.name.toLowerCase().includes(query.trim().toLowerCase())), [banks, query]);
  const validNumber = AccountNumber.safeParse(number).success;

  const check = async () => {
    if (!bank || !validNumber) return;
    setBusy(true);
    setError(null);
    try {
      setResolved(await api.earnings.resolveAccount({ bankCode: bank.code, accountNumber: number }));
    } catch (e) {
      setError(errorText(e, 'We could not check this account. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!bank) return;
    setBusy(true);
    setError(null);
    try {
      await api.earnings.saveAccount({ bankCode: bank.code, accountNumber: number });
      onSaved();
    } catch (e) {
      setError(errorText(e, 'The account was not saved. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={['top', 'bottom']}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {picking ? 'Choose your bank' : 'Bank account'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={picking ? 'Back' : 'Close'}
            onPress={picking ? () => setPicking(false) : onClose}
            style={styles.close}
            hitSlop={8}
          >
            <Text style={{ fontFamily: fonts.bold, fontSize: 20, color: colors.ink }}>{picking ? '‹' : '✕'}</Text>
          </Pressable>
        </View>
        {picking ? (
          <View style={{ flex: 1 }}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search banks"
              placeholderTextColor={colors.muted}
              autoFocus
              style={[s.input, { margin: 16 }]}
            />
            <FlatList
              data={filtered}
              keyExtractor={(b) => b.code}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={banks ? <Text style={[s.muted, { padding: 16 }]}>No bank matches.</Text> : <ActivityIndicator color={colors.ink} />}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setBank(item);
                    setResolved(null);
                    setPicking(false);
                  }}
                  style={({ pressed }) => [styles.bankRow, pressed && { backgroundColor: colors.ground }]}
                >
                  <Text style={{ fontFamily: fonts.regular, fontSize: 15, color: colors.ink }}>{item.name}</Text>
                </Pressable>
              )}
            />
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 6 }}>
              <Text style={s.label}>Bank</Text>
              <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={[s.input, { justifyContent: 'center' }]}>
                <Text style={{ fontFamily: fonts.regular, fontSize: 15, color: bank ? colors.ink : colors.muted }}>{bank?.name ?? 'Choose your bank'}</Text>
              </Pressable>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={s.label}>Account number</Text>
              <TextInput
                value={number}
                onChangeText={(v) => {
                  setNumber(v.replace(/\D/g, '').slice(0, 10));
                  setResolved(null);
                }}
                keyboardType="number-pad"
                placeholder="10 digits"
                placeholderTextColor={colors.muted}
                accessibilityLabel="Account number"
                style={s.input}
              />
            </View>
            {resolved ? (
              <View style={{ gap: 10, backgroundColor: colors.ground, borderRadius: 14, padding: 14 }}>
                <Text style={s.muted}>The bank says this account belongs to</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.ink }}>{resolved.accountName}</Text>
                <Button label={busy ? 'Saving…' : 'Yes, use this account'} disabled={busy} onPress={() => void save()} />
                <Button label="Not me" variant="secondary" onPress={() => setResolved(null)} />
              </View>
            ) : (
              <Button label={busy ? 'Checking…' : 'Check account'} disabled={busy || !bank || !validNumber} onPress={() => void check()} />
            )}
            {error && <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.emberText }}>{error}</Text>}
            <Text style={s.muted}>The name must match yours. We keep only the last 4 digits.</Text>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  stat: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14, gap: 2 },
  statLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted },
  statValue: { fontFamily: fonts.black, fontSize: 22, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 12,
  },
  rowTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  amount: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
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
  bankRow: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
});
