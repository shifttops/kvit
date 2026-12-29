'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useMe } from '~/shared/api/auth';
import { Button } from '~/shared/ui/button';
import { AppHeader } from '~/widgets/app-header';
import { GroupLedgerWidget } from '~/widgets/group-ledger';

type GroupPageProps = {
  params: Promise<{ groupId: string }>;
};

export default function GroupDetailPage({ params }: GroupPageProps) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data: user, isLoading, error, refetch, isFetching } = useMe();

  useEffect(() => {
    if (!isLoading && !error && !user) {
      router.replace(`/login?next=${encodeURIComponent(`/groups/${groupId}`)}`);
    }
  }, [isLoading, error, user, router, groupId]);

  const handleRetry = () => {
    void refetch();
  };

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-12">
        <div
          role="alert"
          className="w-full max-w-[420px] rounded-2xl border border-[#E4E4E7] bg-white p-7 text-center sm:p-8"
        >
          <h1 className="text-lg font-semibold text-[#111111]">Не удалось загрузить данные</h1>

          <p className="mt-2 text-sm text-[#71717A]">
            {error.message || 'Сервер временно недоступен. Попробуйте ещё раз.'}
          </p>

          <Button
            type="button"
            variant="outline"
            className="mt-5 w-full"
            onClick={handleRetry}
            disabled={isFetching}
          >
            {isFetching ? 'Повторяем...' : 'Повторить'}
          </Button>
        </div>
      </main>
    );
  }

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[#71717A]">
        Загрузка...
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <AppHeader user={user} />

      <GroupLedgerWidget groupId={groupId} currentUserId={user.id} />
    </div>
  );
}
