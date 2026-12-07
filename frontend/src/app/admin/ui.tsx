// Small presentational pieces shared by admin pages (server-safe).

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h1 className="text-[32px] font-black leading-tight">{title}</h1>
        {sub && <p className="text-[13px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-[18px] border border-line bg-surface ${className}`}>{children}</section>;
}

const BADGES = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  bad: 'bg-ember-soft text-ember-deep',
  neutral: 'bg-chip text-body',
  ink: 'bg-ink text-on-ink',
} as const;

export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof BADGES; children: React.ReactNode }) {
  return <span className={`inline-flex rounded-lg px-2 py-0.5 text-[11px] font-bold ${BADGES[tone]}`}>{children}</span>;
}

export function ComingSoonPanel({ title, milestone, children }: { title: string; milestone: string; children: React.ReactNode }) {
  return (
    <>
      <PageHeader title={title} sub={`Arrives in ${milestone}`} />
      <Card className="p-6">
        <p className="max-w-2xl text-[15px] leading-relaxed text-body">{children}</p>
      </Card>
    </>
  );
}

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(
    new Date(iso),
  );
