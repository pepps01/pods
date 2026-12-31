import { ApiError } from '@pods/api-client';
import { notFound } from 'next/navigation';
import { publicApi, serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { StoryEditor } from '../story-editor';
import { CreatorGate } from '../studio-ui';

export const metadata = { title: 'Edit story', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function EditStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/studio/${id}`);
  if (user.role === 'reader') return <CreatorGate />;

  const [story, categories] = await Promise.all([
    (await serverApi()).studio.story(id, { cache: 'no-store' }).catch((e: unknown) => {
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
      throw e;
    }),
    publicApi.categories.list({ cache: 'no-store' }).then((r) => r.items, () => []),
  ]);
  // key: a fresh editor per story, so navigating between stories never mixes their state.
  return <StoryEditor key={story.id} initial={story} categories={categories} />;
}
