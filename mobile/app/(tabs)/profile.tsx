import { router } from 'expo-router';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { Button, Card, useUi } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fonts, useColors } from '@/theme';

export default function Profile() {
  const colors = useColors();
  const s = useUi();
  const { user, loading, logout } = useAuth();

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text style={s.h1}>Profile</Text>
        {loading ? (
          <ActivityIndicator color={colors.ink} />
        ) : user ? (
          <>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Avatar name={user.displayName} mediaId={user.avatarMediaId} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.black, fontSize: 22, color: colors.ink }}>{user.displayName}</Text>
                <Text style={s.muted}>
                  @{user.username} · {user.role}
                </Text>
              </View>
            </Card>
            {!user.emailVerified && (
              <Card>
                <Text style={s.body}>Confirm your email to publish stories and receive earnings. Check your inbox, or send the link again in Account.</Text>
              </Card>
            )}
            {user.bio ? (
              <Card>
                <Text style={s.body}>{user.bio}</Text>
              </Card>
            ) : null}
            <Button label="Edit account" onPress={() => router.push('/settings')} />
            <Button label="View public profile" variant="secondary" onPress={() => router.push(`/u/${user.username}`)} />
            <Button label="Sign out" variant="secondary" onPress={logout} />
          </>
        ) : (
          <Card style={{ gap: 14 }}>
            <Text style={s.body}>Sign in to follow writers and pick up where you stopped reading.</Text>
            <Button label="Sign in" onPress={() => router.push('/login')} />
            <Button label="Create an account" variant="secondary" onPress={() => router.push('/signup')} />
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
