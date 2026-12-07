'use client';

import { BIO_MAX, type MeResponse } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Alert, errorMessage, Field, fieldErrors, PrimaryButton } from '@/components/form-bits';
import { ThemePicker } from '@/components/theme-picker';
import { browserApi } from '@/lib/browser-api';
import { IMAGE_ACCEPT, type ImageType, imageProblem, mediaSrc } from '@/lib/media';

const card = 'flex flex-col gap-4 rounded-card border border-line bg-surface p-5';
const h2 = 'text-lg font-black tracking-[-0.01em]';

export function Avatar({ user, size = 64 }: { user: Pick<MeResponse, 'displayName' | 'avatarMediaId'>; size?: number }) {
  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return user.avatarMediaId ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={mediaSrc(user.avatarMediaId)} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-[#2F5D50] font-bold text-white"
      style={{ width: size, height: size, fontSize: size / 3 }}
    >
      {initials}
    </span>
  );
}

export function AccountSettings({ user }: { user: MeResponse }) {
  return (
    <>
      <ProfileCard user={user} />
      {!user.emailVerified && <VerifyCard email={user.email} />}
      {user.role === 'reader' && <CreatorCard verified={user.emailVerified} />}
      <AppearanceCard />
      <PasswordCard />
      <DataCard role={user.role} />
    </>
  );
}

function ProfileCard({ user }: { user: MeResponse }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'save' | 'avatar' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [bio, setBio] = useState(user.bio ?? '');

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const problem = imageProblem(f);
    if (problem) return setError(new Error(problem));
    setBusy('avatar');
    setError(null);
    try {
      const media = await browserApi.media.upload('avatar', f, f.type as ImageType);
      await browserApi.account.updateProfile({ avatarMediaId: media.id });
      router.refresh();
    } catch (err) {
      setError(err);
    }
    setBusy(null);
  }

  async function removeAvatar() {
    setBusy('avatar');
    try {
      await browserApi.account.updateProfile({ avatarMediaId: null });
      router.refresh();
    } catch (err) {
      setError(err);
    }
    setBusy(null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const interests = String(f.get('interests') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setBusy('save');
    setError(null);
    setSaved(false);
    try {
      await browserApi.account.updateProfile({
        displayName: String(f.get('displayName') ?? ''),
        username: String(f.get('username') ?? ''),
        bio: bio.trim() || null,
        interests,
      });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err);
    }
    setBusy(null);
  }

  const fields = fieldErrors(error);
  return (
    <section className={card} aria-labelledby="profile-h">
      <div className="flex items-center gap-4">
        <Avatar user={user} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 id="profile-h" className="text-2xl font-black tracking-[-0.02em]">
            {user.displayName}
          </h1>
          <p className="text-sm text-muted">
            @{user.username} · {user.role === 'reader' ? 'Reader' : user.role === 'creator' ? 'Creator' : 'Admin'}
          </p>
          <div className="flex gap-3 pt-1 text-[13px] font-bold">
            <button type="button" className="text-ember-text" onClick={() => file.current?.click()} disabled={busy === 'avatar'}>
              {busy === 'avatar' ? 'Uploading…' : user.avatarMediaId ? 'Change photo' : 'Add photo'}
            </button>
            {user.avatarMediaId && (
              <button type="button" className="text-muted" onClick={removeAvatar} disabled={busy === 'avatar'}>
                Remove
              </button>
            )}
          </div>
          <input ref={file} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={onAvatar} />
        </div>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field name="displayName" label="Name" autoComplete="name" defaultValue={user.displayName} errors={fields.displayName} />
        <Field name="username" label="Username" autoComplete="username" defaultValue={user.username} errors={fields.username} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Bio</span>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={BIO_MAX}
            rows={3}
            className="rounded-tile border border-line bg-surface px-4 py-3 text-[15px] outline-none focus:border-ink"
          />
          <span className="text-[12px] text-muted">
            {bio.length}/{BIO_MAX}
          </span>
        </label>
        <Field
          name="interests"
          label="Interests"
          required={false}
          defaultValue={user.interests.join(', ')}
          hint="Comma-separated, e.g. romance, horror. Used for For you."
          errors={fields.interests}
        />
        {error ? <Alert>{fields.username?.[0] ?? errorMessage(error)}</Alert> : saved ? <Alert tone="ok">Saved.</Alert> : null}
        <PrimaryButton type="submit" busy={busy === 'save'} className="self-start">
          Save profile
        </PrimaryButton>
      </form>
    </section>
  );
}

function VerifyCard({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<unknown>(null);
  return (
    <section className={card}>
      <h2 className={h2}>Confirm your email</h2>
      <p className="text-[15px] text-body">
        We sent a link to <strong>{email}</strong>. Confirm it to publish stories and receive earnings.
      </p>
      {error ? <Alert>{errorMessage(error)}</Alert> : state === 'sent' ? <Alert tone="ok">Sent. Check your inbox.</Alert> : null}
      <PrimaryButton
        type="button"
        busy={state === 'busy'}
        className="self-start"
        onClick={async () => {
          setState('busy');
          setError(null);
          try {
            await browserApi.account.resendVerification();
            setState('sent');
          } catch (e) {
            setError(e);
            setState('idle');
          }
        }}
      >
        Send the link again
      </PrimaryButton>
    </section>
  );
}

function CreatorCard({ verified }: { verified: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <section className={card}>
      <h2 className={h2}>Write on Pods</h2>
      <p className="text-[15px] text-body">
        Creator mode opens Studio, where you write, publish and sell stories. Readers can follow you and tip you.
      </p>
      {!verified && <p className="text-sm text-muted">Confirm your email first.</p>}
      {error ? <Alert>{errorMessage(error)}</Alert> : null}
      <PrimaryButton
        type="button"
        busy={busy}
        disabled={!verified}
        className="self-start"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await browserApi.account.becomeCreator();
            router.push('/studio');
            router.refresh();
          } catch (e) {
            setError(e);
            setBusy(false);
          }
        }}
      >
        Become a creator
      </PrimaryButton>
    </section>
  );
}

function AppearanceCard() {
  return (
    <section className={card} aria-labelledby="appearance-h">
      <div className="flex flex-col gap-1">
        <h2 id="appearance-h" className={h2}>
          Appearance
        </h2>
        <p className="text-sm text-muted">Dark mode is easier on the eyes at night. The reader is always dark.</p>
      </div>
      <ThemePicker />
    </section>
  );
}

function PasswordCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await browserApi.account.changePassword({
        currentPassword: String(f.get('currentPassword') ?? ''),
        newPassword: String(f.get('newPassword') ?? ''),
      });
      form.reset();
      setDone(true);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  const fields = fieldErrors(error);
  return (
    <section className={card}>
      <h2 className={h2}>Password</h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" errors={fields.currentPassword} />
        <Field name="newPassword" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters. Other devices are signed out." errors={fields.newPassword} />
        {error && !fields.currentPassword && !fields.newPassword ? <Alert>{errorMessage(error)}</Alert> : null}
        {done ? <Alert tone="ok">Password changed. Other devices were signed out.</Alert> : null}
        <PrimaryButton type="submit" busy={busy} className="self-start">
          Change password
        </PrimaryButton>
      </form>
    </section>
  );
}

function DataCard({ role }: { role: MeResponse['role'] }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function onDelete(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await browserApi.account.remove(String(new FormData(e.currentTarget).get('password') ?? ''));
      router.replace('/');
      router.refresh();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section className={card}>
      <h2 className={h2}>Your data</h2>
      <p className="text-[15px] text-body">Download everything Pods holds about you as a JSON file.</p>
      <a
        href="/api/v1/me/export"
        download="pods-data.json"
        className="flex h-11 items-center self-start rounded-full border border-line-strong px-5 text-sm font-bold no-underline"
      >
        Download my data
      </a>
      {role !== 'admin' && (
        <>
          <hr className="border-line" />
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} className="self-start text-sm font-bold text-ember-text">
              Delete my account…
            </button>
          ) : (
            <form onSubmit={onDelete} className="flex flex-col gap-3">
              <p className="text-[15px] text-body">
                This removes your profile, stories, likes, follows and reading history. Payment records are kept as the law
                requires, without your name. {role === 'creator' && 'Withdraw your earnings first.'} This cannot be undone.
              </p>
              <Field name="password" label="Password" type="password" autoComplete="current-password" />
              {error ? <Alert>{errorMessage(error)}</Alert> : null}
              <div className="flex gap-3">
                <button type="submit" disabled={busy} className="h-11 rounded-full bg-danger px-5 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? 'Deleting…' : 'Delete forever'}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="h-11 rounded-full border border-line-strong px-5 text-sm font-bold">
                  Keep my account
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
