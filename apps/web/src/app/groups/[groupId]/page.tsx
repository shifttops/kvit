'use client';

import { use } from 'react';

import { isUuid } from '~/shared/lib/uuid';
import { GroupLedgerSkeleton } from '~/shared/ui/skeleton';
import { ErrorStateCard } from '~/shared/ui/state-card';
import { AppHeader } from '~/widgets/app-header';
import { RequireAuthGate } from '~/widgets/auth-gate';
import { GroupLedgerWidget } from '~/widgets/group-ledger';

type GroupPageProps = {
  params: Promise<{ groupId: string }>;
};

export default function GroupDetailPage({ params }: GroupPageProps) {
  const { groupId } = use(params);
  const validGroupId = isUuid(groupId);

  return (
    <RequireAuthGate
      nextPath={validGroupId ? `/groups/${groupId}` : '/groups'}
      loadingFallback={<GroupLedgerSkeleton withHeader />}
    >
      {(user) => (
        <div className="min-h-screen">
          <AppHeader user={user} />

          {validGroupId ? (
            <GroupLedgerWidget groupId={groupId} currentUserId={user.id} />
          ) : (
            <main className="mx-auto max-w-[1120px] px-4 py-12 sm:px-6">
              <ErrorStateCard
                title="Группа не найдена"
                description="Проверьте ссылку — идентификатор группы указан некорректно."
                backHref="/groups"
                backLabel="Вернуться к группам"
              />
            </main>
          )}
        </div>
      )}
    </RequireAuthGate>
  );
}
