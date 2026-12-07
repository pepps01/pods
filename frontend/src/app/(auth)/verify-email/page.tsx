import { Suspense } from 'react';
import { VerifyEmail } from './verify-email';

export const metadata = { title: 'Confirm your email' };

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}
