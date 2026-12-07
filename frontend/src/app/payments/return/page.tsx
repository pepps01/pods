import { PaymentStatusView } from './payment-status';

export const metadata = { title: 'Payment', robots: { index: false } };
export const dynamic = 'force-dynamic';

/**
 * Where the payment provider sends the payer back. The API confirms the charge itself.
 * `app=1`: the payment started in the mobile app, so this page hands back to it.
 */
export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ reference?: string; app?: string }> }) {
  const { reference = '', app } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ground px-4 py-10">
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-6 text-center">
        <PaymentStatusView reference={reference} fromApp={app === '1'} />
      </div>
    </main>
  );
}
