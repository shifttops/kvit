'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { RegisterForm } from '~/features/auth-form';
import { useMe } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';

function RegisterPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next') ?? undefined;
  const { data: user, isLoading } = useMe();

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(sanitizeNextUrl(nextUrl));
    }
  }, [isLoading, user, router, nextUrl]);

  if (isLoading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[#71717A]">
        Загрузка...
      </div>
    );
  }

  return <RegisterForm nextUrl={nextUrl} />;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterPageInner />
    </Suspense>
  );
}
