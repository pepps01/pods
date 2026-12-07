import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/components/form';
import { Button, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme';

/** Opened from the confirmation email on a phone. */
export default function VerifyEmail() {
  const colors = useColors();
  const s = useUi();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { user, reload } = useAuth();
  const [state, setState] = useState<{ kind: 'working' } | { kind: 'done' } | { kind: 'failed'; message: string }>(() =>
    token ? { kind: 'working' } : { kind: 'failed', message: 'This link is incomplete. Open the link from the email again.' },
  );
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current || !token) return;
    sent.current = true;
    api.account
      .verifyEmail(token)
      .then(async () => {
        if (user) await reload().catch(() => undefined);
        setState({ kind: 'done' });
      })
      .catch((e: unknown) => setState({ kind: 'failed', message: errorMessage(e) }));
  }, [token, user, reload]);

  return (
    <SafeAreaView style={s.screen}>
      <View style={{ padding: 20, gap: 16 }}>
        <Text style={s.h1}>{state.kind === 'working' ? 'Confirming…' : state.kind === 'done' ? 'Email confirmed' : 'Link not valid'}</Text>
        {state.kind === 'working' ? (
          <ActivityIndicator color={colors.ink} />
        ) : (
          <>
            <Text style={s.body}>
              {state.kind === 'done' ? 'Thanks. You can now switch on creator mode and receive earnings.' : state.message}
            </Text>
            <Button label="Continue" onPress={() => router.replace('/(tabs)/profile')} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
