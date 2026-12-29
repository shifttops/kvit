'use client';

import { type FC, type ReactNode, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { consumeLogoutIntent, useMe, type UserDto } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';
import { PageLoadingSkeleton } from '~/shared/ui/skeleton';
import { ErrorStateCard } from '~/shared/ui/state-card';

type RequireAuthGateProps = {
  children: (user: UserDto) => ReactNode;
  loadingFallback?: ReactNode;
  nextPath?: string;
};

export const RequireAuthGate: FC<RequireAuthGateProps> = ({
  children,
  loadingFallback,
  nextPath,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const { data: user, isLoading, error, refetch, isFetching } = useMe();
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (isLoading || error) return;

    if (!user) {
      if (hasRedirectedRef.current) return;
      hasRedirectedRef.current = true;

      if (consumeLogoutIntent()) {
        router.replace('/login');
        return;
      }

      const safeTarget = sanitizeNextUrl(nextPath ?? pathname);
      router.replace(`/login?next=${encodeURIComponent(safeTarget)}`);
      return;
    }

    hasRedirectedRef.current = false;
  }, [isLoading, error, user, nextPath, pathname, router]);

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

  if (isLoading || !user) {
    return <>{loadingFallback ?? <PageLoadingSkeleton />}</>;
  }

  return <>{children(user)}</>;
};
