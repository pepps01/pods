'use client';

import type { AdminCollection } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from '../admin-errors';
import { Badge, Card } from '../ui';

const inputCls = 'h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink';

/** "https://…/s/slug?x" or "slug" → "slug". */
const refOf = (input: string) =>
  input
    .trim()
    .replace(/^https?:\/\/[^/]+/i, '')
    .split(/[?#]/)[0]!
    .split('/')
    .filter(Boolean)
    .pop() ?? '';

export function CollectionsManager({ items }: { items: AdminCollection[] }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await browserApi.admin.collections.create({ title, description });
      setTitle('');
      setDescription('');
      router.refresh();
    } catch (e) {
      setError(adminErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
        className="flex flex-wrap items-end gap-2 rounded-[18px] border border-line bg-surface p-4"
      >
        <label className="flex min-w-[200px] flex-1 flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">New collection</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lagos after dark" required className={inputCls} />
        </label>
        <label className="flex min-w-[240px] flex-[2] flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Description (optional)</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} className={inputCls} />
        </label>
        <button type="submit" disabled={busy} className="h-10 rounded-full bg-ink px-5 text-sm font-bold text-on-ink disabled:opacity-60">
          Create
        </button>
        {error && (
          <p role="alert" className="w-full text-[13px] font-semibold text-ember-text">
            {error}
          </p>
        )}
      </form>
      {items.length === 0 && <p className="text-sm text-muted">No collections yet.</p>}
      {items.map((c) => (
        <CollectionCard key={`${c.id}-${c.updatedAt}`} collection={c} />
      ))}
    </div>
  );
}

function CollectionCard({ collection: c }: { collection: AdminCollection }) {
  const router = useRouter();
  const [title, setTitle] = useState(c.title);
  const [description, setDescription] = useState(c.description);
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = c.stories.map((s) => s.id);
  const dirty = title !== c.title || description !== c.description;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
      return true;
    } catch (e) {
      setError(adminErrorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const setStories = (storyIds: string[]) => run(() => browserApi.admin.collections.update(c.id, { storyIds }));
  const move = (i: number, by: number) => {
    const next = [...ids];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x!);
    void setStories(next);
  };

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[200px] flex-1 flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </label>
        <label className="flex min-w-[240px] flex-[2] flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Description</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} className={inputCls} />
        </label>
        {dirty && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => browserApi.admin.collections.update(c.id, { title, description }))}
            className="h-10 rounded-full bg-ink px-4 text-sm font-bold text-on-ink disabled:opacity-60"
          >
            Save
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => browserApi.admin.collections.update(c.id, { published: !c.published }))}
          className="h-10 rounded-full border border-line-strong px-4 text-sm font-bold disabled:opacity-60"
        >
          {c.published ? 'Unpublish' : 'Publish'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Delete “${c.title}”? The stories themselves are not affected.`)) {
              void run(() => browserApi.admin.collections.remove(c.id));
            }
          }}
          className="h-10 px-2 text-sm font-bold text-ember-text disabled:opacity-60"
        >
          Delete
        </button>
      </div>
      <p className="text-[12px]">{c.published ? <Badge tone="ok">Published</Badge> : <Badge>Draft</Badge>}</p>

      <ol className="flex flex-col gap-1">
        {c.stories.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2 rounded-xl bg-ground px-3 py-2 text-sm">
            <span className="w-5 text-right tabular-nums text-muted">{i + 1}</span>
            <span aria-hidden="true" className="h-8 w-6 shrink-0 rounded" style={{ background: s.coverColor }} />
            <span className="min-w-0 flex-1 truncate font-semibold">{s.title || 'Untitled'}</span>
            <span className="hidden text-muted sm:inline">{s.creator.displayName}</span>
            {s.status !== 'published' && <Badge tone="warn">{s.status}: hidden from Explore</Badge>}
            <button type="button" aria-label="Move up" disabled={busy || i === 0} onClick={() => move(i, -1)} className="size-8 rounded-lg disabled:opacity-30">
              ↑
            </button>
            <button
              type="button"
              aria-label="Move down"
              disabled={busy || i === ids.length - 1}
              onClick={() => move(i, 1)}
              className="size-8 rounded-lg disabled:opacity-30"
            >
              ↓
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void setStories(ids.filter((x) => x !== s.id))}
              className="text-[13px] font-bold text-ember-text"
            >
              Remove
            </button>
          </li>
        ))}
        {!c.stories.length && <li className="text-sm text-muted">No stories yet. Add some below.</li>}
      </ol>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(async () => {
            const story = await browserApi.reader.story(refOf(add));
            if (ids.includes(story.id)) throw new Error('That story is already in this collection');
            await browserApi.admin.collections.update(c.id, { storyIds: [...ids, story.id] });
          });
          if (ok) setAdd('');
        }}
        className="flex flex-wrap gap-2"
      >
        <label className="flex min-w-[240px] flex-1">
          <span className="sr-only">Add a story by link or slug</span>
          <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Add a story: paste its link or slug" required className={`${inputCls} flex-1`} />
        </label>
        <button type="submit" disabled={busy} className="h-10 rounded-full border border-line-strong px-4 text-sm font-bold disabled:opacity-60">
          Add story
        </button>
      </form>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-ember-text">
          {error}
        </p>
      )}
    </Card>
  );
}
