'use client';

import type { FC } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';

import { useLogout, type UserDto } from '~/shared/api/auth';
import { cn } from '~/shared/lib/utils';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';

type AppHeaderProps = {
  user: UserDto;
};

export const AppHeader: FC<AppHeaderProps> = ({ user }) => {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useLogout();

  const isGroupsActive = pathname.startsWith('/groups');
  const initial = user.name.trim().charAt(0).toUpperCase() || 'U';

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        router.push('/login');
      },
    });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E4E7] bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-7">
          <Link
            href="/groups"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] focus-visible:ring-offset-2"
          >
            <BrandMark />
          </Link>

          <nav aria-label="Основная навигация" className="flex items-center gap-5">
            <Link
              href="/groups"
              aria-current={isGroupsActive ? 'page' : undefined}
              className={cn(
                'relative flex h-16 items-center text-sm font-medium transition-colors',
                isGroupsActive
                  ? 'text-[#111111] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#111111]'
                  : 'text-[#71717A] hover:text-[#111111]'
              )}
            >
              Группы
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E4E4E7] bg-[#F4F4F5] text-xs font-semibold text-[#111111]">
              {initial}
            </span>

            <span className="hidden text-sm font-medium text-[#111111] sm:inline">{user.name}</span>
          </div>

          <span className="h-4 w-px bg-[#E4E4E7]" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Выйти из аккаунта"
            onClick={handleLogout}
            disabled={logout.isPending}
            className="text-[#71717A] hover:text-[#111111]"
          >
            <LogOut className="h-4 w-4" />

            <span className="hidden sm:inline">Выйти</span>
          </Button>
        </div>
      </div>
    </header>
  );
};
