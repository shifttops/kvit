'use client';

import { type FC, Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Loader2, Lock } from 'lucide-react';

import { useLogout, useMe } from '~/shared/api/auth';
import { prefetchGroupDetail, useInvitePreview, useJoinInvite } from '~/shared/api/groups';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';
import { InviteCardSkeleton } from '~/shared/ui/skeleton';
import { InlineErrorBanner } from '~/shared/ui/state-card';

type InviteCardWidgetProps = {
  token: string;
};

const InviteCardContent: FC<InviteCardWidgetProps> = ({ token }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const autoJoin = searchParams.get('autojoin') === '1';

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
  const joinMutate = joinInvite.mutate;

  const [isRedirecting, setIsRedirecting] = useState(false);
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [autoJoinFailed, setAutoJoinFailed] = useState(false);
  const autoJoinTriggeredRef = useRef<string | null>(null);

  const autoJoinPath = `/invite/${token}?autojoin=1`;
  const loginHref = `/login?next=${encodeURIComponent(autoJoinPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(autoJoinPath)}`;

  const isAlreadyMember = Boolean(user && invite?.alreadyMember && invite.groupId);
  const existingGroupId = isAlreadyMember ? (invite?.groupId ?? null) : null;

  useEffect(() => {
    if (
      !autoJoin ||
      isAuthLoading ||
      isInviteLoading ||
      authError ||
      inviteError ||
      !user ||
      !invite
    ) {
      return;
    }

    const triggerKey = `${token}:${user.id}`;
    if (autoJoinTriggeredRef.current === triggerKey) {
      return;
    }

    autoJoinTriggeredRef.current = triggerKey;
    setAutoJoinFailed(false);

    if (invite.alreadyMember && invite.groupId) {
      const targetGroupId = invite.groupId;
      setIsRedirecting(true);
      void prefetchGroupDetail(queryClient, targetGroupId).finally(() => {
        router.replace(`/groups/${targetGroupId}`);
      });
      return;
    }

    joinMutate(token, {
      onSuccess: (res) => {
        setIsRedirecting(true);
        router.replace(`/groups/${res.groupId}`);
      },
      onError: () => {
        setAutoJoinFailed(true);
      },
    });
  }, [
    autoJoin,
    isAuthLoading,
    isInviteLoading,
    authError,
    inviteError,
    user,
    invite,
    token,
    joinMutate,
    queryClient,
    router,
  ]);

  const isActionPending =
    joinInvite.isPending || logout.isPending || isRedirecting || isSwitchingAccount;

  const handleOpenExistingGroup = () => {
    if (!existingGroupId || isActionPending) return;
    logout.reset();
    joinInvite.reset();
    setIsRedirecting(true);
    void prefetchGroupDetail(queryClient, existingGroupId).finally(() => {
      router.push(`/groups/${existingGroupId}`);
    });
  };

  const handleJoin = () => {
    if (isActionPending) return;
    logout.reset();
    joinInvite.mutate(token, {
      onSuccess: (res) => {
        setIsRedirecting(true);
        router.replace(`/groups/${res.groupId}`);
      },
    });
  };

  const handleSwitchAccount = () => {
    if (isActionPending) return;
    joinInvite.reset();
    setIsSwitchingAccount(true);
    logout.mutate(undefined, {
      onSuccess: () => {
        router.push(loginHref);
      },
      onError: () => {
        setIsSwitchingAccount(false);
      },
    });
  };

  const isPageLoading = isInviteLoading || isAuthLoading;
  const actionError = joinInvite.error?.message ?? logout.error?.message ?? null;

  const handleDismissActionError = () => {
    joinInvite.reset();
    logout.reset();
  };

  const isAutoJoinTransitioning =
    autoJoin &&
    Boolean(user) &&
    Boolean(invite) &&
    !authError &&
    !inviteError &&
    !autoJoinFailed &&
    (joinInvite.isPending || !joinInvite.error);

  const isSwitchRedirecting = isSwitchingAccount && !logout.isPending && !logout.error;

  if (isPageLoading) {
    return <InviteCardSkeleton />;
  }

  if (inviteError || !invite) {
    return (
      <div role="alert" className="space-y-4 text-center">
        <h1 className="text-xl font-bold text-[#111111]">Ссылка недействительна</h1>

        <p className="text-sm text-[#71717A]">
          Приглашение устарело или было обновлено создателем группы. Попросите новую ссылку.
        </p>

        <Button asChild variant="outline" className="w-full">
          <Link href={user ? '/groups' : '/login'}>На главную</Link>
        </Button>
      </div>
    );
  }

  if (isRedirecting || isAutoJoinTransitioning || isSwitchRedirecting) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center py-8 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#111111]" />

        <h1 className="mt-4 text-lg font-semibold text-[#111111]">
          {isRedirecting
            ? 'Открываем группу...'
            : isSwitchRedirecting
              ? 'Переходим ко входу...'
              : 'Присоединяемся к группе...'}
        </h1>

        <p className="mt-1.5 break-words text-sm text-[#71717A]">{invite.name}</p>
      </div>
    );
  }

  return (
    <div>
      <span
        className={
          isAlreadyMember
            ? 'inline-flex items-center gap-1.5 rounded-full border border-[#111111] bg-[#FAFAFA] px-3 py-1 text-xs font-medium text-[#111111]'
            : 'inline-flex items-center rounded-full border border-[#E4E4E7] bg-[#F4F4F5] px-3 py-1 text-xs font-medium text-[#52525B]'
        }
      >
        {isAlreadyMember ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5 text-[#111111]" />
            Вы уже в группе
          </>
        ) : (
          'Приглашение в группу'
        )}
      </span>

      <h1 className="mt-4 break-words text-2xl font-bold text-[#111111]">{invite.name}</h1>

      {invite.description ? (
        <p className="mt-2 break-words text-sm leading-relaxed text-[#71717A]">
          {invite.description}
        </p>
      ) : null}

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-3 text-xs leading-relaxed text-[#52525B]">
        {isAlreadyMember ? (
          <>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]" />

            <span>
              Вы уже состоите в этой группе · Участников:{' '}
              <strong className="tabular-nums text-[#111111]">{invite.memberCount}</strong>
            </span>
          </>
        ) : (
          <>
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#71717A]" />

            <span>
              Участников в группе:{' '}
              <strong className="tabular-nums text-[#111111]">{invite.memberCount}</strong> ·
              Расходы станут видны после вступления
            </span>
          </>
        )}
      </div>

      {authError ? (
        <div className="mt-4 space-y-2.5">
          <InlineErrorBanner message={`Не удалось проверить сессию: ${authError.message}`} />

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
              {isAlreadyMember ? (
                <Button
                  type="button"
                  className="w-full"
                  onClick={handleOpenExistingGroup}
                  disabled={isActionPending}
                >
                  Перейти в группу
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  className="w-full"
                  onClick={handleJoin}
                  disabled={isActionPending}
                >
                  {joinInvite.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {joinInvite.isPending ? 'Присоединяемся...' : `Присоединиться как ${user.name}`}
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleSwitchAccount}
                disabled={isActionPending}
              >
                {logout.isPending || isSwitchingAccount ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {logout.isPending || isSwitchingAccount ? 'Выходим...' : 'Войти в другой аккаунт'}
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
  );
};

export const InviteCardWidget: FC<InviteCardWidgetProps> = ({ token }) => {
  const { data: user } = useMe();

  return (
    <div className="min-h-screen">
      <header className="px-6 py-5">
        <Link href={user ? '/groups' : '/login'}>
          <BrandMark />
        </Link>
      </header>

      <main className="flex min-h-[calc(100vh-84px)] items-center justify-center px-4 pb-12">
        <div className="w-full max-w-[460px] rounded-2xl border border-[#E4E4E7] bg-white p-7 sm:p-8">
          <Suspense fallback={<InviteCardSkeleton />}>
            <InviteCardContent key={token} token={token} />
          </Suspense>
        </div>
      </main>
    </div>
  );
};
