import {
  Lato_400Regular,
  Lato_400Regular_Italic,
  Lato_700Bold,
  Lato_900Black,
  useFonts,
} from '@expo-google-fonts/lato';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/lib/auth';
import { trackScreen } from '@/lib/firebase';
import { listenForPushTaps } from '@/lib/push';
import { useColors, useScheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colors = useColors();
  const scheme = useScheme();
  const [loaded] = useFonts({ Lato_400Regular, Lato_400Regular_Italic, Lato_700Bold, Lato_900Black });

  useEffect(() => {
    if (loaded) void SplashScreen.hideAsync();
  }, [loaded]);

  useEffect(() => listenForPushTaps(), []);

  // Screen views for Firebase Analytics: the first path segment only, so no ids or usernames are sent.
  const pathname = usePathname();
  useEffect(() => {
    const parts = pathname.split('/').filter(Boolean);
    trackScreen(parts.length === 0 ? '/' : parts.length === 1 ? `/${parts[0]}` : `/${parts[0]}/:id`);
  }, [pathname]);

  // The window behind the screens (seen during transitions and keyboard moves) follows the mode.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.ground);
  }, [colors.ground]);

  if (!loaded) return null;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ground } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="login" options={{ presentation: 'modal' }} />
          <Stack.Screen name="signup" options={{ presentation: 'modal' }} />
          <Stack.Screen name="studio/[id]" />
          <Stack.Screen name="u/[username]" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="payments/return" />
          <Stack.Screen name="earnings" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="forgot-password" options={{ presentation: 'modal' }} />
          <Stack.Screen name="reset-password" />
          <Stack.Screen name="verify-email" />
          <Stack.Screen name="s/[slug]" options={{ animation: 'fade', contentStyle: { backgroundColor: colors.night } }} />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
