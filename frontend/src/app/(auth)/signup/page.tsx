import { Suspense } from 'react';
import { AuthForm } from '@/components/auth-form';

export const metadata = { title: 'Create an account', robots: { index: false, follow: false } };

export default function SignupPage() {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Join Pods</h1>
        <p className="text-[15px] text-muted">Follow writers, save your place, and read stories like a status.</p>
      </header>
      <Suspense>
        <AuthForm mode="signup" />
      </Suspense>
    </>
  );
}
