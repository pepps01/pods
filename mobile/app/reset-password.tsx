import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, Field, fieldErrors, Notice } from '@/components/form';
import { Button, useUi, Wordmark } from '@/components/ui';
import { api } from '@/lib/api';

/** Opened from the reset email on a phone (pods://reset-password?token=… or the https app link). */
export default function ResetPassword() {
  const s = useUi();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fields = fieldErrors(error);
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Wordmark size={36} />
        <Text style={s.h1}>{done ? 'Password changed' : 'Choose a new password'}</Text>
        {done ? (
          <>
            <Text style={s.body}>You’ve been signed out everywhere. Sign in with your new password.</Text>
            <Button label="Sign in" onPress={() => router.replace('/login')} />
          </>
        ) : (
          <>
            <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" hint="At least 10 characters" errors={fields.password} />
            {error ? <Notice>{fields.token?.[0] ?? errorMessage(error)}</Notice> : null}
            <Button
              label={busy ? 'Changing…' : 'Change password'}
              disabled={busy || !token}
              onPress={async () => {
                setBusy(true);
                setError(null);
                try {
                  await api.account.resetPassword({ token: token ?? '', password });
                  setDone(true);
                } catch (e) {
                  setError(e);
                }
                setBusy(false);
              }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
