import { Suspense } from 'react';
import { AuthForm } from '@/components/auth-form';

export const metadata = { title: 'Sign in', robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Welcome back</h1>
        <p className="text-[15px] text-muted">Sign in to pick up where you stopped reading.</p>
      </header>
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </>
  );
}
