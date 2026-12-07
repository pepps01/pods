import type { LoginRequest, MeResponse, SignupRequest } from '@pods/contracts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, tokenStore } from './api';

interface AuthState {
  user: MeResponse | null;
  /** True until the stored session has been checked on launch. */
  loading: boolean;
  login(body: LoginRequest): Promise<void>;
  signup(body: SignupRequest): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore the session from the keychain on launch.
  useEffect(() => {
    (async () => {
      try {
        if (await refreshSession()) setUser(await api.me());
      } catch {
        /* stay signed out */
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (body: LoginRequest) => {
    const res = await api.auth.login(body);
    if (res.tokens) await tokenStore.save(res.tokens);
    setUser(res.user);
  }, []);

  const signup = useCallback(async (body: SignupRequest) => {
    const res = await api.auth.signup(body);
    if (res.tokens) await tokenStore.save(res.tokens);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    const refresh = await tokenStore.getRefresh();
    await api.auth.logout(refresh ?? undefined).catch(() => undefined);
    await tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, login, signup, logout }), [user, loading, login, signup, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
