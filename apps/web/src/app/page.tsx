'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { LoginForm } from '~/features/auth-form';
import { useMe } from '~/shared/api/auth';

export default function HomePage() {
  const router = useRouter();
  const { data: user, isLoading } = useMe();

  useEffect(() => {
    if (!isLoading && user) {
      router.replace('/groups');
    }
  }, [isLoading, user, router]);

  if (isLoading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[#71717A]">
        Загрузка...
      </div>
    );
  }

  return <LoginForm />;
}
