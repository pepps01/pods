import type { StoryStatus } from '@pods/contracts';
import Link from 'next/link';

const STATUS: Record<StoryStatus, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-chip text-body' },
  scheduled: { label: 'Scheduled', cls: 'bg-warning-soft text-warning' },
  published: { label: 'Published', cls: 'bg-success-soft text-success' },
  hidden: { label: 'Hidden', cls: 'bg-ember-soft text-ember-deep' },
};

export function StatusBadge({ status }: { status: StoryStatus }) {
  const s = STATUS[status];
  return <span className={`inline-flex rounded-lg px-2 py-0.5 text-[11px] font-bold ${s.cls}`}>{s.label}</span>;
}

/** Shown instead of Studio to accounts without creator mode. */
export function CreatorGate() {
  return (
    <main className="flex flex-col gap-4 px-4 py-6 lg:px-0">
      <h1 className="text-3xl font-black tracking-[-0.02em]">Studio</h1>
      <section className="flex max-w-2xl flex-col gap-3 rounded-card border border-line bg-surface p-5 text-[15px] leading-relaxed text-body">
        <p>
          Studio is where creators write and publish stories. Your account is a reader account, so writing is
          switched off.
        </p>
        <p>Switch on creator mode from your profile. You need to confirm your email first.</p>
        <Link href="/profile" className="self-start text-sm font-bold text-ember-text">
          Become a creator
        </Link>
      </section>
    </main>
  );
}
