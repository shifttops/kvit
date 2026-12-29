'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useMe } from '~/shared/api/auth';
import { AppHeader } from '~/widgets/app-header';
import { GroupLedgerWidget } from '~/widgets/group-ledger';

type GroupPageProps = {
  params: Promise<{ groupId: string }>;
};

export default function GroupDetailPage({ params }: GroupPageProps) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data: user, isLoading } = useMe();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(`/groups/${groupId}`)}`);
    }
  }, [isLoading, user, router, groupId]);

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
