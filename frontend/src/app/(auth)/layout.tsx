import { Wordmark } from '@/components/wordmark';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center gap-8 px-4 py-10">
      <Wordmark size={40} />
      {children}
    </main>
  );
}
