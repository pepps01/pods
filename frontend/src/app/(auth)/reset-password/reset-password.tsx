'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Alert, errorMessage, Field, fieldErrors, PrimaryButton } from '@/components/form-bits';
import { browserApi } from '@/lib/browser-api';

export function ResetPassword() {
  const token = useSearchParams().get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [mismatch, setMismatch] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    if (password !== String(f.get('confirm') ?? '')) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setBusy(true);
    setError(null);
    try {
      await browserApi.account.resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  if (done) {
    return (
      <section className="flex flex-col gap-3">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Password changed</h1>
        <p className="text-[15px] text-muted">You&rsquo;ve been signed out on every device. Sign in with your new password.</p>
        <Link href="/login" className="flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-on-ink no-underline hover:text-on-ink">
          Sign in
        </Link>
      </section>
    );
  }

  const fields = fieldErrors(error);
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Choose a new password</h1>
        <p className="text-[15px] text-muted">This signs you out everywhere else.</p>
      </header>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field name="password" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters" errors={fields.password} />
        <Field name="confirm" label="Type it again" type="password" autoComplete="new-password" errors={mismatch ? ['The passwords are different'] : undefined} />
        {error ? <Alert>{fields.token?.[0] ?? errorMessage(error)}</Alert> : null}
        <PrimaryButton type="submit" busy={busy}>
          Change password
        </PrimaryButton>
      </form>
      <Link href="/forgot-password" className="text-center text-sm font-bold text-ember-text">
        Need a new link?
      </Link>
    </>
  );
}
