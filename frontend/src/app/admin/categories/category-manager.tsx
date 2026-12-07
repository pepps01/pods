'use client';

import { ApiError } from '@pods/api-client';
import type { AdminCategory } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const errorText = (e: unknown) =>
  e instanceof ApiError
    ? e.fields
      ? Object.entries(e.fields)
          .map(([k, v]) => `${k}: ${v.join(', ')}`)
          .join(' · ')
      : e.message
    : 'Something went wrong';

const inputCls = 'h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink';

export function CategoryManager({ items }: { items: AdminCategory[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const nextSort = items.length ? Math.max(...items.map((c) => c.sortOrder)) + 1 : 0;

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() =>
            browserApi.admin.categories.create({ name: newName, slug: newSlug, sortOrder: nextSort }),
          );
          if (ok) {
            setNewName('');
            setNewSlug('');
            setSlugTouched(false);
          }
        }}
        className="flex flex-wrap items-end gap-2 rounded-[18px] border border-line bg-surface p-4"
      >
        <label className="flex min-w-[180px] flex-1 flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">New category</span>
          <input
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (!slugTouched) setNewSlug(slugify(e.target.value));
            }}
            placeholder="e.g. Sci-fi"
            required
            className={inputCls}
          />
        </label>
        <label className="flex min-w-[160px] flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Slug (used in URLs)</span>
          <input
            value={newSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setNewSlug(e.target.value);
            }}
            required
            className={`${inputCls} font-mono`}
          />
        </label>
        <button type="submit" disabled={busy} className="h-10 rounded-full bg-ink px-5 text-sm font-bold text-white disabled:opacity-60">
          Add category
        </button>
      </form>

      {error && (
        <p role="alert" className="rounded-xl bg-ember-soft px-4 py-3 text-sm font-semibold text-ember-deep">
          {error}
        </p>
      )}

      <section className="overflow-hidden rounded-[18px] border border-line bg-surface">
        {items.length === 0 && <p className="p-8 text-center text-sm text-muted">No categories yet.</p>}
        <ul>
          {items.map((c) =>
            editing === c.id ? (
              <li key={c.id} className="border-b border-[#EFEDE9] px-4 py-3 last:border-0">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const ok = await run(() =>
                      browserApi.admin.categories.update(c.id, {
                        name: String(f.get('name')),
                        slug: String(f.get('slug')),
                        sortOrder: Number(f.get('sortOrder')),
                      }),
                    );
                    if (ok) setEditing(null);
                  }}
                  className="flex flex-wrap items-end gap-2"
                >
                  <label className="flex min-w-[160px] flex-1 flex-col gap-1">
                    <span className="text-[12px] font-semibold text-muted">Name</span>
                    <input name="name" defaultValue={c.name} required className={inputCls} />
                  </label>
                  <label className="flex min-w-[140px] flex-col gap-1">
                    <span className="text-[12px] font-semibold text-muted">Slug</span>
                    <input name="slug" defaultValue={c.slug} required className={`${inputCls} font-mono`} />
                  </label>
                  <label className="flex w-24 flex-col gap-1">
                    <span className="text-[12px] font-semibold text-muted">Sort</span>
                    <input name="sortOrder" type="number" min={0} defaultValue={c.sortOrder} className={inputCls} />
                  </label>
                  <button type="submit" disabled={busy} className="h-10 rounded-full bg-ink px-4 text-sm font-bold text-white">
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="h-10 rounded-full border border-line-strong px-4 text-sm font-semibold"
                  >
                    Cancel
                  </button>
                </form>
              </li>
            ) : (
              <li key={c.id} className="flex items-center gap-3 border-b border-[#EFEDE9] px-4 py-3 last:border-0">
                <span className="w-8 text-right font-mono text-[12px] text-muted tabular-nums">{c.sortOrder}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{c.name}</span>
                  <span className="font-mono text-[12px] text-muted">/{c.slug}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(c.id)}
                  className="h-9 rounded-full border border-line-strong px-3.5 text-[13px] font-semibold"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Delete “${c.name}”? This is written to the audit log.`)) {
                      void run(() => browserApi.admin.categories.remove(c.id));
                    }
                  }}
                  className="h-9 rounded-full border border-ember-text px-3.5 text-[13px] font-bold text-ember-text"
                >
                  Delete
                </button>
              </li>
            ),
          )}
        </ul>
      </section>
    </div>
  );
}
