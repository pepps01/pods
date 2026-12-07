import { serverApi } from '@/lib/api';
import { PageHeader } from '../ui';
import { CollectionsManager } from './collections-manager';

export const metadata = { title: 'Collections' };
export const dynamic = 'force-dynamic';

export default async function CollectionsPage() {
  const { items } = await (await serverApi()).admin.collections.list({ cache: 'no-store' });
  return (
    <>
      <PageHeader
        title="Collections"
        sub="Curated rows of stories on Explore. Only published collections with at least one published story are shown."
      />
      <CollectionsManager items={items} />
    </>
  );
}
