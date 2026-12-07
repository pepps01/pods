import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, Field, fieldErrors, Notice } from '@/components/form';
import { Button, useUi, Wordmark } from '@/components/ui';
import { api } from '@/lib/api';
import { Text } from 'react-native';

export default function ForgotPassword() {
  const s = useUi();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Wordmark size={36} />
        <Text style={s.h1}>Forgot your password?</Text>
        <Text style={s.body}>We’ll email you a link to choose a new one.</Text>
        {sent ? (
          <Notice tone="ok">If {email} has a Pods account, a link is on its way. It works for one hour.</Notice>
        ) : (
          <>
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" errors={fieldErrors(error).email} />
            {error ? <Notice>{errorMessage(error)}</Notice> : null}
            <Button
              label={busy ? 'Sending…' : 'Send link'}
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                setError(null);
                try {
                  await api.account.forgotPassword(email.trim());
                  setSent(true);
                } catch (e) {
                  setError(e);
                }
                setBusy(false);
              }}
            />
          </>
        )}
        <Button label="Back to sign in" variant="secondary" onPress={() => router.replace('/login')} />
      </ScrollView>
    </SafeAreaView>
  );
}
