import { serverApi } from '@/lib/api';
import { PageHeader } from '../ui';
import { CategoryManager } from './category-manager';

export const metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const { items } = await (await serverApi()).admin.categories.list({ cache: 'no-store' });
  return (
    <>
      <PageHeader
        title="Categories"
        sub="Shown on Explore and in the story editor. Lower sort numbers come first."
      />
      <CategoryManager items={items} />
    </>
  );
}
