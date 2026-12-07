import { router } from 'expo-router';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { colors, fonts } from '@/theme';

export default function Profile() {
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
              <View
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  backgroundColor: '#2F5D50',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 20, color: colors.surface }}>
                  {user.displayName.slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.black, fontSize: 22, color: colors.ink }}>{user.displayName}</Text>
                <Text style={s.muted}>
                  @{user.username} · {user.role}
                </Text>
              </View>
            </Card>
            <Card>
              <Text style={s.body}>Editing your profile and switching on creator mode arrive with the rest of M1.</Text>
            </Card>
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
