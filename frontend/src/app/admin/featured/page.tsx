import { serverApi } from '@/lib/api';
import { PageHeader } from '../ui';
import { FeaturedManager } from './featured-manager';

export const metadata = { title: 'Featured' };
export const dynamic = 'force-dynamic';

export default async function FeaturedPage() {
  const { items } = await (await serverApi()).admin.featured.list({ cache: 'no-store' });
  return (
    <>
      <PageHeader
        title="Featured"
        sub="Stories and writers shown at the top of Explore. Lower order numbers come first; an end date takes an item down automatically."
      />
      <FeaturedManager items={items} />
    </>
  );
}
