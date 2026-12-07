/**
 * Mobile push port. Expo's push service in production (it fronts APNs and FCM), a logger
 * locally. Chosen by PUSH_DRIVER.
 */
export const PUSH = Symbol('Push');

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Opened by the app when the notification is tapped, e.g. `{ url: '/s/the-long-rain' }`. */
  data?: Record<string, string>;
}

export interface PushResult {
  /** Tokens the push service says are no longer valid; callers delete them. */
  invalidTokens: string[];
}

export interface PushPort {
  send(messages: PushMessage[]): Promise<PushResult>;
}
