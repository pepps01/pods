'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/components/form-bits';
import { browserApi } from '@/lib/browser-api';

export function VerifyEmail() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<{ kind: 'working' } | { kind: 'done' } | { kind: 'failed'; message: string }>(() =>
    token ? { kind: 'working' } : { kind: 'failed', message: 'This link is incomplete. Open the link from the email again.' },
  );
  const sent = useRef(false);

  useEffect(() => {
    // Strict mode runs effects twice; the link only works once.
    if (sent.current) return;
    sent.current = true;
    if (!token) return;
    browserApi.account
      .verifyEmail(token)
      .then(() => setState({ kind: 'done' }))
      .catch((e: unknown) => setState({ kind: 'failed', message: errorMessage(e) }));
  }, [token]);

  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-3xl font-black tracking-[-0.02em]">
        {state.kind === 'working' ? 'Confirming…' : state.kind === 'done' ? 'Email confirmed' : 'Link not valid'}
      </h1>
      <p className="text-[15px] text-muted">
        {state.kind === 'working'
          ? 'One moment.'
          : state.kind === 'done'
            ? 'Thanks. You can now switch on creator mode and receive earnings.'
            : state.message}
      </p>
      {state.kind !== 'working' && (
        <Link href="/profile" className="self-start text-sm font-bold text-ember-text">
          {state.kind === 'done' ? 'Go to your profile' : 'Send a new link from your profile'}
        </Link>
      )}
    </section>
  );
}
