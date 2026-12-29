'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { LoginForm } from '~/features/auth-form';
import { useMe } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';

function LoginPageInner() {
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

  return <LoginForm nextUrl={nextUrl} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}
