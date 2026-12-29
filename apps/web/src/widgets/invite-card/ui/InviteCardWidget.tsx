'use client';

import type { FC } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';

import { useLogout, useMe } from '~/shared/api/auth';
import { useInvitePreview, useJoinInvite } from '~/shared/api/groups';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';

type InviteCardWidgetProps = {
  token: string;
};

export const InviteCardWidget: FC<InviteCardWidgetProps> = ({ token }) => {
  const router = useRouter();
  const { data: user } = useMe();
  const { data: invite, isLoading, error } = useInvitePreview(token);
  const joinInvite = useJoinInvite();
  const logout = useLogout();

  const currentPath = `/invite/${token}`;
  const loginHref = `/login?next=${encodeURIComponent(currentPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(currentPath)}`;

  const handleJoin = () => {
    joinInvite.mutate(token, {
      onSuccess: (res) => {
        router.push(`/groups/${res.groupId}`);
      },
    });
  };

  const handleSwitchAccount = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        router.push(loginHref);
      },
    });
  };

  return (
    <div className="min-h-screen">
      <header className="px-6 py-5">
        <Link href={user ? '/groups' : '/login'}>
          <BrandMark />
        </Link>
      </header>

      <main className="flex min-h-[calc(100vh-84px)] items-center justify-center px-4 pb-12">
        <div className="w-full max-w-[460px] rounded-2xl border border-[#E4E4E7] bg-white p-7 sm:p-8">
          {isLoading ? (
            <div className="py-8 text-center text-sm text-[#71717A]">Проверяем приглашение...</div>
          ) : error || !invite ? (
            <div className="space-y-4 text-center">
              <h1 className="text-xl font-bold text-[#111111]">Ссылка недействительна</h1>

              <p className="text-sm text-[#71717A]">
                Приглашение устарело или было обновлено создателем группы. Попросите новую ссылку.
              </p>

              <Button asChild variant="outline" className="w-full">
                <Link href={user ? '/groups' : '/login'}>На главную</Link>
              </Button>
            </div>
          ) : (
            <div>
              <span className="inline-flex items-center rounded-full border border-[#E4E4E7] bg-[#F4F4F5] px-3 py-1 text-xs font-medium text-[#52525B]">
                Приглашение в группу
              </span>

              <h1 className="mt-4 text-2xl font-bold text-[#111111]">{invite.name}</h1>

              {invite.description ? (
                <p className="mt-2 text-sm leading-relaxed text-[#71717A]">{invite.description}</p>
              ) : null}

              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-3 text-xs leading-relaxed text-[#52525B]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#71717A]" />

                <span>
                  Участников в группе:{' '}
                  <strong className="text-[#111111]">{invite.memberCount}</strong> · Расходы станут
                  видны после вступления
                </span>
              </div>

              {joinInvite.error ? (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
                >
                  {joinInvite.error.message}
                </div>
              ) : null}

              {user ? (
                <div className="mt-6 space-y-2.5">
                  <Button
                    type="button"
                    className="w-full"
                    onClick={handleJoin}
                    disabled={joinInvite.isPending}
                  >
                    {joinInvite.isPending ? 'Присоединяемся...' : `Присоединиться как ${user.name}`}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={handleSwitchAccount}
                    disabled={logout.isPending}
                  >
                    Войти в другой аккаунт
                  </Button>
                </div>
              ) : (
                <div className="mt-6 space-y-2.5">
                  <Button asChild className="w-full">
                    <Link href={loginHref}>Войти и присоединиться</Link>
                  </Button>

                  <Button asChild variant="outline" className="w-full">
                    <Link href={registerHref}>Создать аккаунт</Link>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
