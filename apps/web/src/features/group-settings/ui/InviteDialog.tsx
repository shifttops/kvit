'use client';

import { type FC, useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';

import { type MemberRole, useRotateInvite } from '~/shared/api/groups';
import { Button } from '~/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '~/shared/ui/dialog';
import { Input } from '~/shared/ui/input';
import { InlineErrorBanner } from '~/shared/ui/state-card';

type InviteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  groupName: string;
  inviteToken: string;
  myRole: MemberRole;
};

export const InviteDialog: FC<InviteDialogProps> = ({
  open,
  onOpenChange,
  groupId,
  groupName,
  inviteToken,
  myRole,
}) => {
  const rotateInvite = useRotateInvite(groupId);
  const resetRotateError = rotateInvite.reset;

  const [origin, setOrigin] = useState(process.env.NEXT_PUBLIC_APP_URL ?? '');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    resetRotateError();
    setCopyError(null);
    setCopied(false);
  }, [open, resetRotateError]);

  const inviteUrl = `${origin}/invite/${inviteToken}`;

  const handleCopy = async () => {
    setCopyError(null);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
      setCopyError('Не удалось скопировать ссылку. Скопируйте её вручную из поля выше.');
    }
  };

  const handleRotate = () => {
    if (rotateInvite.isPending) return;
    setCopyError(null);
    rotateInvite.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="break-words">Пригласить в «{groupName}»</DialogTitle>

          <DialogDescription>
            Отправьте эту ссылку друзьям — после входа они смогут вступить в группу и видеть общие
            расходы.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 pt-1">
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label="Ссылка-приглашение"
              value={inviteUrl}
              className="font-mono text-xs text-[#52525B]"
            />

            <Button type="button" onClick={handleCopy} className="shrink-0">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}

              {copied ? 'Скопировано' : 'Скопировать'}
            </Button>
          </div>

          {copyError ? (
            <InlineErrorBanner message={copyError} onDismiss={() => setCopyError(null)} />
          ) : null}

          {rotateInvite.error ? (
            <InlineErrorBanner
              message={rotateInvite.error.message}
              onDismiss={() => resetRotateError()}
            />
          ) : null}

          {myRole === 'owner' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRotate}
                disabled={rotateInvite.isPending}
                className="px-2 text-xs"
              >
                {rotateInvite.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}

                {rotateInvite.isPending ? 'Обновляем...' : 'Обновить ссылку'}
              </Button>

              <span className="text-xs text-[#71717A]">Старая ссылка перестанет работать</span>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
};
