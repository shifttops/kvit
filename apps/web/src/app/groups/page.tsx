'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useMe } from '~/shared/api/auth';
import { AppHeader } from '~/widgets/app-header';
import { GroupsListWidget } from '~/widgets/groups-list';

export default function GroupsPage() {
  const router = useRouter();
  const { data: user, isLoading } = useMe();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login?next=/groups');
    }
  }, [isLoading, user, router]);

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

      <GroupsListWidget />
    </div>
  );
}
