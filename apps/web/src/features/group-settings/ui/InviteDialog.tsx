'use client';

import { type FC, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';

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
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL ?? 'https://kvit.cupworks.dev');
  const inviteUrl = `${origin}/invite/${inviteToken}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleRotate = () => rotateInvite.mutate();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Пригласить в «{groupName}»</DialogTitle>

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

          {rotateInvite.error ? (
            <div
              role="alert"
              className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
            >
              {rotateInvite.error.message}
            </div>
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
                <RefreshCw className="h-3.5 w-3.5" />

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
