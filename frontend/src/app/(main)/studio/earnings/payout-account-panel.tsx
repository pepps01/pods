'use client';

import { ApiError } from '@pods/api-client';
import { AccountNumber, type Bank, type PayoutAccount, type ResolvedAccount } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi } from '@/lib/browser-api';

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : fallback;

/**
 * The bank account withdrawals go to. Two steps: check the account with the bank (shows the
 * name on it), then save it. The server checks it again when saving.
 */
export function PayoutAccountPanel({ account }: { account: PayoutAccount | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!account);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [bankCode, setBankCode] = useState('');
  const [number, setNumber] = useState('');
  const [resolved, setResolved] = useState<ResolvedAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing || banks) return;
    browserApi.earnings
      .banks()
      .then((b) => setBanks(b.items))
      .catch(() => setError('Could not load the list of banks. Refresh to try again.'));
  }, [editing, banks]);

  const validNumber = AccountNumber.safeParse(number).success;

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankCode || !validNumber) return;
    setBusy(true);
    setError(null);
    try {
      setResolved(await browserApi.earnings.resolveAccount({ bankCode, accountNumber: number }));
    } catch (err) {
      setError(errorText(err, 'We could not check this account. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await browserApi.earnings.saveAccount({ bankCode, accountNumber: number });
      setEditing(false);
      setResolved(null);
      setNumber('');
      router.refresh();
    } catch (err) {
      setError(errorText(err, 'The account was not saved. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="account-h" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <h2 id="account-h" className="text-[15px] font-bold">
        Bank account
      </h2>

      {!editing && account ? (
        <>
          <div>
            <p className="text-[15px] font-bold">{account.accountName}</p>
            <p className="text-sm text-muted">
              {account.bankName} ••{account.accountLast4}
            </p>
          </div>
          <button type="button" onClick={() => setEditing(true)} className="h-10 self-start rounded-full border border-line-strong px-4 text-[13px] font-bold">
            Change account
          </button>
        </>
      ) : (
        <form onSubmit={(e) => void check(e)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-semibold text-muted">Bank</span>
            <select
              value={bankCode}
              onChange={(e) => {
                setBankCode(e.target.value);
                setResolved(null);
              }}
              disabled={!banks}
              className="h-11 rounded-xl border border-line bg-surface px-3 text-[15px] outline-none focus:border-ink"
            >
              <option value="">{banks ? 'Choose your bank' : 'Loading banks…'}</option>
              {banks?.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-semibold text-muted">Account number</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              value={number}
              onChange={(e) => {
                setNumber(e.target.value.replace(/\D/g, ''));
                setResolved(null);
              }}
              placeholder="10 digits"
              className="h-11 w-48 rounded-xl border border-line bg-surface px-3 text-[15px] tabular-nums outline-none focus:border-ink"
            />
          </label>

          {resolved ? (
            <div className="flex flex-col gap-2 rounded-xl bg-ground p-3">
              <p className="text-[13px] text-muted">The bank says this account belongs to</p>
              <p className="text-[16px] font-bold">{resolved.accountName}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={busy}
                  className="h-10 rounded-full bg-ink px-5 text-[13px] font-bold text-on-ink disabled:opacity-60"
                >
                  {busy ? 'Saving…' : 'Yes, use this account'}
                </button>
                <button type="button" onClick={() => setResolved(null)} className="h-10 px-3 text-[13px] font-bold text-muted">
                  Not me
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || !bankCode || !validNumber}
                className="h-10 rounded-full bg-ink px-5 text-[13px] font-bold text-on-ink disabled:opacity-40"
              >
                {busy ? 'Checking…' : 'Check account'}
              </button>
              {account && (
                <button type="button" onClick={() => setEditing(false)} className="h-10 px-3 text-[13px] font-bold text-muted">
                  Cancel
                </button>
              )}
            </div>
          )}
          <p className="text-[12px] text-muted">The name must match yours. We keep only the last 4 digits.</p>
        </form>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-ember-text">
          {error}
        </p>
      )}
    </section>
  );
}
