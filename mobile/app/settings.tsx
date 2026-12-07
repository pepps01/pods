import { BIO_MAX } from '@pods/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { errorMessage, Field, fieldErrors, Notice } from '@/components/form';
import { Button, Card, s } from '@/components/ui';
import { api, SITE_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pickAndUpload } from '@/lib/images';
import { colors, fonts } from '@/theme';

const h2 = { fontFamily: fonts.black, fontSize: 18, color: colors.ink } as const;

export default function Settings() {
  const { user, reload, adopt, forget } = useAuth();
  if (!user) {
    return (
      <SafeAreaView style={s.screen}>
        <View style={{ padding: 20, gap: 16 }}>
          <Text style={s.body}>Sign in to change your account.</Text>
          <Button label="Sign in" onPress={() => router.replace('/login')} />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={12}>
            <Text style={{ fontFamily: fonts.bold, color: colors.emberText }}>‹ Back</Text>
          </Pressable>
          <Text style={s.h1}>Account</Text>
          <ProfileCard key={user.id} reload={reload} />
          {!user.emailVerified && <VerifyCard email={user.email} />}
          {user.role === 'reader' && <CreatorCard verified={user.emailVerified} adopt={adopt} />}
          <PasswordCard adopt={adopt} />
          <DataCard role={user.role} forget={forget} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ProfileCard({ reload }: { reload: () => Promise<void> }) {
  const { user } = useAuth();
  const [v, setV] = useState({
    displayName: user!.displayName,
    username: user!.username,
    bio: user!.bio ?? '',
    interests: user!.interests.join(', '),
  });
  const [busy, setBusy] = useState<'save' | 'photo' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));

  const save = async () => {
    setBusy('save');
    setError(null);
    setSaved(false);
    try {
      await api.account.updateProfile({
        displayName: v.displayName,
        username: v.username,
        bio: v.bio.trim() || null,
        interests: v.interests.split(',').map((x) => x.trim()).filter(Boolean),
      });
      await reload();
      setSaved(true);
    } catch (e) {
      setError(e);
    }
    setBusy(null);
  };

  const photo = async (remove = false) => {
    setBusy('photo');
    setError(null);
    try {
      if (remove) {
        await api.account.updateProfile({ avatarMediaId: null });
        setLocalPhoto(null);
      } else {
        const picked = await pickAndUpload('avatar', [1, 1]);
        if (picked) {
          await api.account.updateProfile({ avatarMediaId: picked.id });
          setLocalPhoto(picked.uri);
        }
      }
      await reload();
    } catch (e) {
      setError(e);
    }
    setBusy(null);
  };

  const fields = fieldErrors(error);
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={user!.displayName} mediaId={user!.avatarMediaId} uri={localPhoto} size={64} />
        <View style={{ gap: 6 }}>
          <Pressable accessibilityRole="button" onPress={() => void photo()} disabled={!!busy}>
            <Text style={{ fontFamily: fonts.bold, color: colors.emberText }}>
              {busy === 'photo' ? 'Uploading…' : user!.avatarMediaId ? 'Change photo' : 'Add photo'}
            </Text>
          </Pressable>
          {user!.avatarMediaId && (
            <Pressable accessibilityRole="button" onPress={() => void photo(true)} disabled={!!busy}>
              <Text style={{ fontFamily: fonts.bold, color: colors.muted }}>Remove photo</Text>
            </Pressable>
          )}
        </View>
      </View>
      <Field label="Name" value={v.displayName} onChangeText={set('displayName')} autoCapitalize="words" errors={fields.displayName} />
      <Field label="Username" value={v.username} onChangeText={set('username')} errors={fields.username} />
      <Field
        label="Bio"
        value={v.bio}
        onChangeText={set('bio')}
        multiline
        maxLength={BIO_MAX}
        autoCapitalize="sentences"
        autoCorrect
        hint={`${v.bio.length}/${BIO_MAX}`}
        errors={fields.bio}
      />
      <Field label="Interests" value={v.interests} onChangeText={set('interests')} hint="Comma-separated, e.g. romance, horror" errors={fields.interests} />
      {error ? <Notice>{fields.username?.[0] ?? errorMessage(error)}</Notice> : saved ? <Notice tone="ok">Saved.</Notice> : null}
      <Button label={busy === 'save' ? 'Saving…' : 'Save profile'} onPress={() => void save()} disabled={!!busy} />
    </Card>
  );
}

function VerifyCard({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<unknown>(null);
  return (
    <Card style={{ gap: 12 }}>
      <Text style={h2}>Confirm your email</Text>
      <Text style={s.body}>We sent a link to {email}. Confirm it to publish stories and receive earnings.</Text>
      {error ? <Notice>{errorMessage(error)}</Notice> : state === 'sent' ? <Notice tone="ok">Sent. Check your inbox.</Notice> : null}
      <Button
        label={state === 'busy' ? 'Sending…' : 'Send the link again'}
        variant="secondary"
        disabled={state === 'busy'}
        onPress={async () => {
          setState('busy');
          setError(null);
          try {
            await api.account.resendVerification();
            setState('sent');
          } catch (e) {
            setError(e);
            setState('idle');
          }
        }}
      />
    </Card>
  );
}

function CreatorCard({ verified, adopt }: { verified: boolean; adopt: ReturnType<typeof useAuth>['adopt'] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Card style={{ gap: 12 }}>
      <Text style={h2}>Write on Pods</Text>
      <Text style={s.body}>Creator mode lets you write, publish and sell stories. Readers can follow and tip you.</Text>
      {!verified && <Text style={s.muted}>Confirm your email first.</Text>}
      {error ? <Notice>{errorMessage(error)}</Notice> : null}
      <Button
        label={busy ? 'Switching on…' : 'Become a creator'}
        disabled={!verified || busy}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            await adopt(await api.account.becomeCreator());
            router.replace('/(tabs)/create');
          } catch (e) {
            setError(e);
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

function PasswordCard({ adopt }: { adopt: ReturnType<typeof useAuth>['adopt'] }) {
  const [v, setV] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const fields = fieldErrors(error);
  return (
    <Card style={{ gap: 12 }}>
      <Text style={h2}>Password</Text>
      <Field label="Current password" value={v.currentPassword} onChangeText={(x) => setV((o) => ({ ...o, currentPassword: x }))} secureTextEntry autoComplete="current-password" errors={fields.currentPassword} />
      <Field
        label="New password"
        value={v.newPassword}
        onChangeText={(x) => setV((o) => ({ ...o, newPassword: x }))}
        secureTextEntry
        autoComplete="new-password"
        hint="At least 10 characters. Other devices are signed out."
        errors={fields.newPassword}
      />
      {error && !fields.currentPassword && !fields.newPassword ? <Notice>{errorMessage(error)}</Notice> : null}
      {done ? <Notice tone="ok">Password changed.</Notice> : null}
      <Button
        label={busy ? 'Changing…' : 'Change password'}
        variant="secondary"
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          setError(null);
          setDone(false);
          try {
            await adopt(await api.account.changePassword(v));
            setV({ currentPassword: '', newPassword: '' });
            setDone(true);
          } catch (e) {
            setError(e);
          }
          setBusy(false);
        }}
      />
    </Card>
  );
}

function DataCard({ role, forget }: { role: string; forget: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  return (
    <Card style={{ gap: 12 }}>
      <Text style={h2}>Your data</Text>
      <Text style={s.body}>Download everything Pods holds about you from your profile on the web.</Text>
      <Button label="Open on the web" variant="secondary" onPress={() => void Linking.openURL(`${SITE_URL}/profile`)} />
      {role !== 'admin' &&
        (!confirming ? (
          <Pressable accessibilityRole="button" onPress={() => setConfirming(true)}>
            <Text style={{ fontFamily: fonts.bold, color: colors.emberText }}>Delete my account…</Text>
          </Pressable>
        ) : (
          <View style={{ gap: 12 }}>
            <Text style={s.body}>
              This removes your profile, stories, likes, follows and reading history. Payment records are kept as the law requires, without
              your name. {role === 'creator' ? 'Withdraw your earnings first. ' : ''}This cannot be undone.
            </Text>
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
            {error ? <Notice>{errorMessage(error)}</Notice> : null}
            <Button
              label={busy ? 'Deleting…' : 'Delete forever'}
              disabled={busy || !password}
              onPress={() =>
                Alert.alert('Delete your account?', 'This cannot be undone.', [
                  { text: 'Keep it', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      setBusy(true);
                      setError(null);
                      try {
                        await api.account.remove(password);
                        await forget();
                        router.replace('/');
                      } catch (e) {
                        setError(e);
                        setBusy(false);
                      }
                    },
                  },
                ])
              }
            />
            <Button label="Keep my account" variant="secondary" onPress={() => setConfirming(false)} />
          </View>
        ))}
    </Card>
  );
}
