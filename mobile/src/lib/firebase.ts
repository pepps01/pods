/**
 * Firebase Analytics (app-wide usage: screens, sign-ups, sign-ins). Needs a development or
 * store build with the Firebase config files; in Expo Go, or before those files exist, every
 * call is a no-op. Never send names, emails or story text here: only screen names and
 * event names with non-identifying parameters.
 */
type FirebaseAnalytics = {
  logScreenView(p: { screen_name: string; screen_class: string }): Promise<void>;
  logEvent(name: string, params?: Record<string, string | number | boolean>): Promise<void>;
  logLogin(p: { method: string }): Promise<void>;
  logSignUp(p: { method: string }): Promise<void>;
};

let instance: FirebaseAnalytics | null | undefined;

function analytics(): FirebaseAnalytics | null {
  if (instance !== undefined) return instance;
  try {
    // Loaded lazily so a missing native module cannot break the app.
    const mod = require('@react-native-firebase/analytics') as { default: () => FirebaseAnalytics };
    instance = mod.default();
  } catch {
    instance = null;
  }
  return instance;
}

/** Called on every route change (the root layout watches the path). */
export function trackScreen(name: string) {
  void analytics()?.logScreenView({ screen_name: name, screen_class: name }).catch(() => undefined);
}

export function trackSignUp(method: 'password') {
  void analytics()?.logSignUp({ method }).catch(() => undefined);
}

export function trackLogin(method: 'password') {
  void analytics()?.logLogin({ method }).catch(() => undefined);
}

export function trackEvent(name: string, params?: Record<string, string | number | boolean>) {
  void analytics()?.logEvent(name, params).catch(() => undefined);
}
