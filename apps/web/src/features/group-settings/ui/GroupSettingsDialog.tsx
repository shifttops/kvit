'use client';

import { type FC, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { z } from 'zod';

import { type MemberRole, useRotateInvite, useUpdateGroup } from '~/shared/api/groups';
import { Button } from '~/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/shared/ui/dialog';
import { Input } from '~/shared/ui/input';
import { Label } from '~/shared/ui/label';
import { Separator } from '~/shared/ui/separator';
import { InlineErrorBanner } from '~/shared/ui/state-card';
import { Textarea } from '~/shared/ui/textarea';

const editGroupSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(80, 'Не длиннее 80 символов'),
  description: z.string().trim().max(240, 'Не длиннее 240 символов').optional(),
});

type EditGroupValues = z.infer<typeof editGroupSchema>;

type GroupSettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  initialName: string;
  initialDescription: string | null;
  inviteToken: string;
  myRole: MemberRole;
};

export const GroupSettingsDialog: FC<GroupSettingsDialogProps> = ({
  open,
  onOpenChange,
  groupId,
  initialName,
  initialDescription,
  inviteToken,
  myRole,
}) => {
  const updateGroup = useUpdateGroup(groupId);
  const rotateInvite = useRotateInvite(groupId);
  const resetUpdateError = updateGroup.reset;
  const resetRotateError = rotateInvite.reset;

  const [origin, setOrigin] = useState(process.env.NEXT_PUBLIC_APP_URL ?? '');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpenRef = useRef(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EditGroupValues>({
    resolver: zodResolver(editGroupSchema),
    defaultValues: {
      name: initialName,
      description: initialDescription ?? '',
    },
  });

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

    reset({
      name: initialName,
      description: initialDescription ?? '',
    });
    resetUpdateError();
    resetRotateError();
    setCopyError(null);
    setCopied(false);
  }, [open, initialName, initialDescription, reset, resetUpdateError, resetRotateError]);

  const inviteUrl = `${origin}/invite/${inviteToken}`;
  const isOwner = myRole === 'owner';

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

  const handleOpenChange = (nextOpen: boolean) => {
    if (updateGroup.isPending && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleClose = () => handleOpenChange(false);

  const handleFormSubmit = (values: EditGroupValues) => {
    if (!isOwner || updateGroup.isPending) return;
    updateGroup.mutate(
      {
        name: values.name,
        description: values.description ?? '',
      },
      {
        onSuccess: () => onOpenChange(false),
      }
    );
  };

  const mutationError = updateGroup.error?.message ?? rotateInvite.error?.message ?? null;

  const handleDismissMutationError = () => {
    resetUpdateError();
    resetRotateError();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!updateGroup.isPending} className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Настройки группы</DialogTitle>

          <DialogDescription className="sr-only">
            Изменение названия, описания и ссылки-приглашения группы
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-group-name">Название группы</Label>

            <Input
              id="edit-group-name"
              disabled={!isOwner}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'edit-group-name-error' : undefined}
              {...register('name')}
            />

            {errors.name ? (
              <p id="edit-group-name-error" role="alert" className="text-xs text-[#111111]">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-group-desc">
              Описание <span className="font-normal text-[#71717A]">(необязательно)</span>
            </Label>

            <Textarea
              id="edit-group-desc"
              rows={3}
              disabled={!isOwner}
              placeholder="Короткое описание поездки или компании"
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'edit-group-desc-error' : undefined}
              {...register('description')}
            />

            {errors.description ? (
              <p id="edit-group-desc-error" role="alert" className="text-xs text-[#111111]">
                {errors.description.message}
              </p>
            ) : null}
          </div>

          <Separator />

          <div className="space-y-2.5">
            <Label htmlFor="invite-url-input">Ссылка-приглашение</Label>

            <div className="flex gap-2">
              <Input
                id="invite-url-input"
                readOnly
                value={inviteUrl}
                className="font-mono text-xs text-[#52525B]"
              />

              <Button type="button" variant="outline" onClick={handleCopy} className="shrink-0">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}

                {copied ? 'Скопировано' : 'Скопировать'}
              </Button>
            </div>

            {copyError ? (
              <InlineErrorBanner message={copyError} onDismiss={() => setCopyError(null)} />
            ) : null}

            {isOwner ? (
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

          {mutationError ? (
            <InlineErrorBanner message={mutationError} onDismiss={handleDismissMutationError} />
          ) : null}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={handleClose}
              disabled={updateGroup.isPending}
            >
              {isOwner ? 'Отмена' : 'Закрыть'}
            </Button>

            {isOwner ? (
              <Button type="submit" disabled={updateGroup.isPending}>
                {updateGroup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {updateGroup.isPending ? 'Сохраняем...' : 'Сохранить изменения'}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
