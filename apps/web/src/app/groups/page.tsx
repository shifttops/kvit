'use client';

import { GroupsListSkeleton } from '~/shared/ui/skeleton';
import { AppHeader } from '~/widgets/app-header';
import { RequireAuthGate } from '~/widgets/auth-gate';
import { GroupsListWidget } from '~/widgets/groups-list';

export default function GroupsPage() {
  return (
    <RequireAuthGate nextPath="/groups" loadingFallback={<GroupsListSkeleton withHeader />}>
      {(user) => (
        <div className="min-h-screen">
          <AppHeader user={user} />

          <GroupsListWidget />
        </div>
      )}
    </RequireAuthGate>
  );
}
