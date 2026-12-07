import type { AnalyticsEvent } from '@pods/contracts';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { api } from './api';

// Reader events for creator stats, batched. Best effort.

const KEY = 'pods.anonId';
const FLUSH_MS = 5000;
const queue: AnalyticsEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let anon: Promise<string> | null = null;
let listening = false;

const randomId = () => Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join('');

function anonId(): Promise<string> {
  anon ??= (async () => {
    try {
      const saved = await SecureStore.getItemAsync(KEY);
      if (saved) return saved;
      const id = randomId();
      await SecureStore.setItemAsync(KEY, id);
      return id;
    } catch {
      return randomId();
    }
  })();
  return anon;
}

async function flush() {
  clearTimeout(timer);
  timer = undefined;
  const id = await anonId();
  while (queue.length) {
    const events = queue.splice(0, 50);
    await api.analytics.send({ anonId: id, events }).catch(() => undefined);
  }
}

export function track(event: Omit<AnalyticsEvent, 'at'>) {
  queue.push({ ...event, at: new Date().toISOString() });
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', (s) => s !== 'active' && void flush());
  }
  if (queue.length >= 50) void flush();
  else timer ??= setTimeout(() => void flush(), FLUSH_MS);
}
