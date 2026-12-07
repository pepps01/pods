/** Placeholder for screens whose milestone has not been built yet. */
export function ComingSoon({ title, milestone, children }: { title: string; milestone: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-col gap-4 px-4 py-6 lg:px-0">
      <h1 className="text-3xl font-black tracking-[-0.02em]">{title}</h1>
      <section className="rounded-card border border-line bg-surface p-5">
        <p className="text-[15px] leading-relaxed text-body">{children}</p>
        <p className="mt-3 text-[13px] font-bold uppercase tracking-[0.08em] text-ember-text">Arrives in {milestone}</p>
      </section>
    </main>
  );
}
