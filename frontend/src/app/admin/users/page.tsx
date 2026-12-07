import { type Search, UsersView } from './users-view';

export const metadata = { title: 'Users' };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Search> }) {
  return <UsersView sp={await searchParams} title="Users" />;
}
