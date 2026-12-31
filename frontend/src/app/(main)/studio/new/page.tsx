import { publicApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { StoryEditor } from '../story-editor';
import { CreatorGate } from '../studio-ui';

export const metadata = { title: 'Write a story', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function NewStoryPage() {
  const user = await requireUser('/studio/new');
  if (user.role === 'reader') return <CreatorGate />;
  const categories = await publicApi.categories.list({ cache: 'no-store' }).then((r) => r.items, () => []);
  return <StoryEditor initial={null} categories={categories} />;
}
