'use client';

import { RegisterForm } from '~/features/auth-form';
import { GuestOnlyGate } from '~/widgets/auth-gate';

export default function RegisterPage() {
  return <GuestOnlyGate>{(nextUrl) => <RegisterForm nextUrl={nextUrl} />}</GuestOnlyGate>;
}
