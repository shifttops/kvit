'use client';

import { LoginForm } from '~/features/auth-form';
import { GuestOnlyGate } from '~/widgets/auth-gate';

export default function LoginPage() {
  return <GuestOnlyGate>{(nextUrl) => <LoginForm nextUrl={nextUrl} />}</GuestOnlyGate>;
}
