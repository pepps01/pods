import { FakeCheckout } from './fake-checkout';

export const metadata = { title: 'Test checkout', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Stands in for the provider's checkout page while PAYMENT_PROVIDER=fake. */
export default async function FakeCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ callback?: string }>;
}) {
  const { reference } = await params;
  const { callback } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ground px-4 py-10">
      <div className="w-full max-w-sm rounded-card border-2 border-dashed border-ember bg-surface p-6">
        <FakeCheckout reference={reference} callback={callback ?? null} />
      </div>
    </main>
  );
}
