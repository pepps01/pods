'use client';

import { useEffect } from 'react';
import { applyTheme, THEME_KEY } from '@/lib/theme';

/** Follows the system setting while the choice is "system", and choices made in other tabs. */
export function ThemeWatcher() {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystem = () => applyTheme();
    const onStorage = (e: StorageEvent) => e.key === THEME_KEY && applyTheme();
    media.addEventListener('change', onSystem);
    window.addEventListener('storage', onStorage);
    return () => {
      media.removeEventListener('change', onSystem);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return null;
}
