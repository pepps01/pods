import { colors as lightColors, coverColors, darkColors, type Palette, radius, spacing } from '@pods/tokens';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useSyncExternalStore } from 'react';
import { Appearance, useColorScheme } from 'react-native';

export { coverColors, radius, spacing, type Palette };

/**
 * The reader's palette. The reader sits on the dark `night` surface in both modes, so its
 * text and controls use these fixed values (`surface` there means white), not the theme.
 */
export const nightColors: Palette = lightColors;

/** Lato faces loaded in app/_layout.tsx. React Native needs one family name per weight. */
export const fonts = {
  regular: 'Lato_400Regular',
  italic: 'Lato_400Regular_Italic',
  bold: 'Lato_700Bold',
  black: 'Lato_900Black',
} as const;

// ---- Light / dark choice -------------------------------------------------------------------

export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'pods.theme';
const listeners = new Set<() => void>();

function readChoice(): ThemeChoice {
  try {
    const v = SecureStore.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

let choice: ThemeChoice = readChoice();

/**
 * Tells the OS which mode the app is in, so native parts (alerts, pickers, keyboard) match.
 * Runs at import time, before the first screen renders, so there is no flash of the wrong mode.
 */
function applyChoice(c: ThemeChoice) {
  Appearance.setColorScheme(c === 'system' ? 'unspecified' : c);
}
applyChoice(choice);

export function setThemeChoice(next: ThemeChoice): void {
  choice = next;
  applyChoice(next);
  try {
    if (next === 'system') void SecureStore.deleteItemAsync(KEY);
    else SecureStore.setItem(KEY, next);
  } catch {
    /* not saved; applies until the app restarts */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The stored choice (System / Light / Dark), for the settings switch. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice);
}

/** The mode in effect right now. */
export function useScheme(): 'light' | 'dark' {
  const system = useColorScheme();
  const c = useThemeChoice();
  if (c !== 'system') return c;
  return system === 'dark' ? 'dark' : 'light';
}

export function useColors(): Palette {
  return useScheme() === 'dark' ? darkColors : lightColors;
}

const cache = new WeakMap<object, { light?: unknown; dark?: unknown }>();

/**
 * Styles that depend on the palette. Write `const makeStyles = (colors: Palette) =>
 * StyleSheet.create({...})` at module level and call `useStyles(makeStyles)` in the component;
 * each factory runs once per mode.
 */
export function useStyles<T>(factory: (colors: Palette) => T): T {
  const scheme = useScheme();
  const build = useCallback(() => {
    let entry = cache.get(factory);
    if (!entry) cache.set(factory, (entry = {}));
    return (entry[scheme] ??= factory(scheme === 'dark' ? darkColors : lightColors)) as T;
  }, [factory, scheme]);
  return build();
}
