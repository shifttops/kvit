'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { useMe } from '~/shared/api/auth';
import { PageLoadingSkeleton } from '~/shared/ui/skeleton';
import { ErrorStateCard } from '~/shared/ui/state-card';

export default function HomePage() {
  const router = useRouter();
  const { data: user, isLoading, error, refetch, isFetching } = useMe();
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (isLoading || error || hasRedirectedRef.current) return;
    hasRedirectedRef.current = true;
    router.replace(user ? '/groups' : '/login');
  }, [isLoading, error, user, router]);

  if (error) {
    return (
      <ErrorStateCard
        fullScreen
        title="Не удалось загрузить данные"
        description={error.message || 'Сервер временно недоступен. Попробуйте ещё раз.'}
        onRetry={() => void refetch()}
        isRetrying={isFetching}
      />
    );
  }

  return <PageLoadingSkeleton />;
}
