import { createApiClient } from '@pods/api-client';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const REFRESH_KEY = 'pods.refreshToken';

/**
 * In development the API runs on the same computer as Metro, so we reuse the host
 * Expo Go connected to (your PC's LAN address). Set EXPO_PUBLIC_API_URL to override.
 */
function apiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:4000/api/v1`;
}

export const API_URL = apiBaseUrl();

/** Public web address for share links (the web reader opens them). */
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL ?? 'http://localhost:3000';

// The access token lives in memory only; the refresh token in the device keychain.
let accessToken: string | undefined;

export const tokenStore = {
  async save(tokens: { accessToken: string; refreshToken: string }) {
    accessToken = tokens.accessToken;
    await SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken);
  },
  async clear() {
    accessToken = undefined;
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  },
  getRefresh: () => SecureStore.getItemAsync(REFRESH_KEY),
};

const mobileHeaders = { 'x-pods-client': 'mobile' };

let refreshing: Promise<boolean> | null = null;

/** Rotates the session with the stored refresh token. Shared by concurrent 401s. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const refresh = await tokenStore.getRefresh();
    if (!refresh) return false;
    try {
      const res = await bare.auth.refresh(refresh);
      if (!res.tokens) return false;
      await tokenStore.save(res.tokens);
      return true;
    } catch {
      await tokenStore.clear();
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Client without the refresh hook (used for the refresh call itself). */
const bare = createApiClient({ baseUrl: API_URL, headers: mobileHeaders });

export const api = createApiClient({
  baseUrl: API_URL,
  headers: mobileHeaders,
  getAccessToken: () => accessToken,
  onUnauthorized: refreshSession,
});
