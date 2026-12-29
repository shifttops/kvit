'use client';

import { type FC, type ReactNode, Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { useMe } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';
import { PageLoadingSkeleton } from '~/shared/ui/skeleton';
import { ErrorStateCard } from '~/shared/ui/state-card';

type GuestOnlyGateProps = {
  children: ReactNode | ((nextUrl?: string) => ReactNode);
};

const GuestOnlyGateInner: FC<GuestOnlyGateProps> = ({ children }) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next') ?? undefined;
  const { data: user, isLoading, error, refetch, isFetching } = useMe();
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (isLoading || error) return;

    if (user) {
      if (hasRedirectedRef.current) return;
      hasRedirectedRef.current = true;
      router.replace(sanitizeNextUrl(nextParam));
      return;
    }

    hasRedirectedRef.current = false;
  }, [isLoading, error, user, nextParam, router]);

  if (error) {
    return (
      <ErrorStateCard
        fullScreen
        title="Не удалось проверить сессию"
        description={error.message || 'Сервер временно недоступен. Попробуйте ещё раз.'}
        onRetry={() => void refetch()}
        isRetrying={isFetching}
      />
    );
  }

  if (isLoading || user) {
    return <PageLoadingSkeleton />;
  }

  return <>{typeof children === 'function' ? children(nextParam) : children}</>;
};

export const GuestOnlyGate: FC<GuestOnlyGateProps> = ({ children }) => {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <GuestOnlyGateInner>{children}</GuestOnlyGateInner>
    </Suspense>
  );
};
