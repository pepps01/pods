'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, errorMessage, Field, fieldErrors, PrimaryButton } from '@/components/form-bits';
import { browserApi } from '@/lib/browser-api';

export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setBusy(true);
    setError(null);
    try {
      await browserApi.account.forgotPassword(email);
      setSentTo(email);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Forgot your password?</h1>
        <p className="text-[15px] text-muted">We&rsquo;ll email you a link to choose a new one.</p>
      </header>
      {sentTo ? (
        <Alert tone="ok">If {sentTo} has a Pods account, a link is on its way. It works for one hour.</Alert>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field name="email" label="Email" type="email" autoComplete="email" errors={fieldErrors(error).email} />
          {error ? <Alert>{errorMessage(error)}</Alert> : null}
          <PrimaryButton type="submit" busy={busy}>
            Send link
          </PrimaryButton>
        </form>
      )}
      <Link href="/login" className="text-center text-sm font-bold text-ember-text">
        Back to sign in
      </Link>
    </>
  );
}
