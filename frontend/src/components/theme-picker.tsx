'use client';

import { useSyncExternalStore } from 'react';
import { readThemeChoice, saveThemeChoice, type ThemeChoice } from '@/lib/theme';

const choices: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const subscribe = (cb: () => void) => {
  window.addEventListener('pods-theme', cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener('pods-theme', cb);
    window.removeEventListener('storage', cb);
  };
};

/** System / Light / Dark switch. The server renders "System"; the stored choice shows after hydration. */
export function ThemePicker() {
  const current = useSyncExternalStore(subscribe, readThemeChoice, () => 'system' as const);
  return (
    <div role="radiogroup" aria-label="Appearance" className="flex self-start rounded-full border border-line bg-ground p-1">
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={current === c.value}
          onClick={() => saveThemeChoice(c.value)}
          className={`h-9 rounded-full px-4 text-[13px] font-bold ${current === c.value ? 'bg-ink text-on-ink' : 'text-body hover:text-ink'}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
