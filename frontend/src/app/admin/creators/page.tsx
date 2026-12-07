import { type Search, UsersView } from '../users/users-view';

export const metadata = { title: 'Creators' };

/** Creators are users with the creator role. Payout and KYC status join this view in M7. */
export default async function CreatorsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return <UsersView sp={await searchParams} title="Creators" fixedRole="creator" />;
}
