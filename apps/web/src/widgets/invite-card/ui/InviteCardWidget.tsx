'use client';

import type { FC } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Lock } from 'lucide-react';

import { useLogout, useMe } from '~/shared/api/auth';
import { useInvitePreview, useJoinInvite } from '~/shared/api/groups';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';
import { InviteCardSkeleton } from '~/shared/ui/skeleton';
import { InlineErrorBanner } from '~/shared/ui/state-card';

type InviteCardWidgetProps = {
  token: string;
};

export const InviteCardWidget: FC<InviteCardWidgetProps> = ({ token }) => {
  const router = useRouter();
  const {
    data: user,
    isLoading: isAuthLoading,
    error: authError,
    refetch: refetchAuth,
    isFetching: isAuthFetching,
  } = useMe();
  const { data: invite, isLoading: isInviteLoading, error: inviteError } = useInvitePreview(token);
  const joinInvite = useJoinInvite();
  const logout = useLogout();

  const currentPath = `/invite/${token}`;
  const loginHref = `/login?next=${encodeURIComponent(currentPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(currentPath)}`;

  const isActionPending = joinInvite.isPending || logout.isPending;

  const handleJoin = () => {
    if (isActionPending) return;
    logout.reset();
    joinInvite.mutate(token, {
      onSuccess: (res) => {
        router.push(`/groups/${res.groupId}`);
      },
    });
  };

  const handleSwitchAccount = () => {
    if (isActionPending) return;
    joinInvite.reset();
    logout.mutate(undefined, {
      onSuccess: () => {
        router.push(loginHref);
      },
    });
  };

  const isPageLoading = isInviteLoading || isAuthLoading;
  const actionError = joinInvite.error?.message ?? logout.error?.message ?? null;

  const handleDismissActionError = () => {
    joinInvite.reset();
    logout.reset();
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
          {isPageLoading ? (
            <InviteCardSkeleton />
          ) : inviteError || !invite ? (
            <div role="alert" className="space-y-4 text-center">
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

              <h1 className="mt-4 break-words text-2xl font-bold text-[#111111]">{invite.name}</h1>

              {invite.description ? (
                <p className="mt-2 break-words text-sm leading-relaxed text-[#71717A]">
                  {invite.description}
                </p>
              ) : null}

              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-3 text-xs leading-relaxed text-[#52525B]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#71717A]" />

                <span>
                  Участников в группе:{' '}
                  <strong className="tabular-nums text-[#111111]">{invite.memberCount}</strong> ·
                  Расходы станут видны после вступления
                </span>
              </div>

              {authError ? (
                <div className="mt-4 space-y-2.5">
                  <InlineErrorBanner
                    message={`Не удалось проверить сессию: ${authError.message}`}
                  />

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => void refetchAuth()}
                    disabled={isAuthFetching}
                  >
                    {isAuthFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {isAuthFetching ? 'Проверяем...' : 'Повторить'}
                  </Button>
                </div>
              ) : (
                <>
                  {actionError ? (
                    <InlineErrorBanner
                      message={actionError}
                      onDismiss={handleDismissActionError}
                      className="mt-4"
                    />
                  ) : null}

                  {user ? (
                    <div className="mt-6 space-y-2.5">
                      <Button
                        type="button"
                        className="w-full"
                        onClick={handleJoin}
                        disabled={isActionPending}
                      >
                        {joinInvite.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {joinInvite.isPending
                          ? 'Присоединяемся...'
                          : `Присоединиться как ${user.name}`}
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={handleSwitchAccount}
                        disabled={isActionPending}
                      >
                        {logout.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {logout.isPending ? 'Выходим...' : 'Войти в другой аккаунт'}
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
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
