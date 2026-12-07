'use client';

import { ApiError } from '@pods/api-client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

type Mode = 'login' | 'signup';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '');
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (mode === 'login') {
        await browserApi.auth.login({ email: get('email'), password: get('password') });
      } else {
        await browserApi.auth.signup({
          email: get('email'),
          password: get('password'),
          displayName: get('displayName'),
          username: get('username'),
        });
      }
      router.replace(next);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields ?? {});
      } else {
        setError('Could not reach Pods. Check your connection and try again.');
      }
      setBusy(false);
    }
  }

  const fieldError = (name: string) =>
    fields[name]?.length ? (
      <span id={`${name}-error`} className="text-[13px] text-ember-text">
        {fields[name]!.join('. ')}
      </span>
    ) : null;

  const input = (name: string, label: string, type = 'text', autoComplete?: string, hint?: string) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-bold">{label}</span>
      <input
        name={name}
        type={type}
        required
        autoComplete={autoComplete}
        aria-invalid={fields[name] ? true : undefined}
        aria-describedby={fields[name] ? `${name}-error` : undefined}
        className="h-12 rounded-tile border border-line bg-surface px-4 text-[15px] outline-none focus:border-ink"
      />
      {hint && !fields[name] ? <span className="text-[12px] text-muted">{hint}</span> : null}
      {fieldError(name)}
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {mode === 'signup' && (
        <>
          {input('displayName', 'Name', 'text', 'name')}
          {input('username', 'Username', 'text', 'username', 'Letters, numbers and underscores; people find you by @username')}
        </>
      )}
      {input('email', 'Email', 'email', 'email')}
      {input(
        'password',
        'Password',
        'password',
        mode === 'login' ? 'current-password' : 'new-password',
        mode === 'signup' ? 'At least 10 characters' : undefined,
      )}

      {mode === 'login' && (
        <Link href="/forgot-password" className="-mt-2 self-end text-[13px] font-bold text-ember-text">
          Forgot password?
        </Link>
      )}

      {error && (
        <p role="alert" className="rounded-tile bg-ember-soft px-4 py-3 text-sm font-semibold text-ember-deep">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-1 h-12 rounded-full bg-ink text-[15px] font-bold text-on-ink disabled:opacity-60"
      >
        {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>

      <p className="text-center text-sm text-muted">
        {mode === 'login' ? (
          <>
            New to Pods?{' '}
            <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-bold text-ember-text">
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-bold text-ember-text">
              Sign in
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
