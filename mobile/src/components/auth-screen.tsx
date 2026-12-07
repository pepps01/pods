import { ApiError } from '@pods/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme';
import { Button, useUi, Wordmark } from './ui';

type Mode = 'login' | 'signup';

export function AuthScreen({ mode }: { mode: Mode }) {
  const colors = useColors();
  const s = useUi();
  const { login, signup } = useAuth();
  const [values, setValues] = useState({ displayName: '', username: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof values) => (v: string) => setValues((x) => ({ ...x, [k]: v }));

  async function submit() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (mode === 'login') await login({ email: values.email, password: values.password });
      else await signup(values);
      router.back();
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        setFields(e.fields ?? {});
      } else {
        setError('Could not reach Pods. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  const field = (
    key: keyof typeof values,
    label: string,
    props: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) => (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={values[key]}
        onChangeText={set(key)}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.muted}
        style={[s.input, fields[key] && { borderColor: colors.emberText }]}
        {...props}
      />
      {fields[key] && <Text style={[s.muted, { color: colors.emberText }]}>{fields[key]!.join('. ')}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
          <Wordmark size={36} />
          <Text style={s.h1}>{mode === 'login' ? 'Welcome back' : 'Join Pods'}</Text>
          {mode === 'signup' && (
            <>
              {field('displayName', 'Name', { autoCapitalize: 'words', autoComplete: 'name' })}
              {field('username', 'Username', { autoComplete: 'username' })}
            </>
          )}
          {field('email', 'Email', { keyboardType: 'email-address', autoComplete: 'email' })}
          {field('password', 'Password', {
            secureTextEntry: true,
            autoComplete: mode === 'login' ? 'current-password' : 'new-password',
          })}
          {error && (
            <Text accessibilityRole="alert" style={[s.body, { color: colors.emberDeep }]}>
              {error}
            </Text>
          )}
          <Button
            label={busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            onPress={submit}
            disabled={busy}
          />
          {mode === 'login' && (
            <Button label="Forgot password?" variant="secondary" onPress={() => router.push('/forgot-password')} />
          )}
          <Button
            label={mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
            variant="secondary"
            onPress={() => router.replace(mode === 'login' ? '/signup' : '/login')}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
