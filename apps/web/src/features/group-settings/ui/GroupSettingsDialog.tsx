'use client';

import { type FC, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy, RefreshCw } from 'lucide-react';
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
  const [copied, setCopied] = useState(false);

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
    if (open) {
      reset({
        name: initialName,
        description: initialDescription ?? '',
      });
      updateGroup.reset();
      rotateInvite.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialName, initialDescription, reset]);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL ?? 'https://kvit.cupworks.dev');
  const inviteUrl = `${origin}/invite/${inviteToken}`;
  const isOwner = myRole === 'owner';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleRotate = () => {
    rotateInvite.mutate();
  };

  const handleClose = () => onOpenChange(false);

  const handleFormSubmit = (values: EditGroupValues) => {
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Настройки группы</DialogTitle>

          <DialogDescription className="sr-only">
            Изменение названия, описания и ссылки-приглашения группы
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-group-name">Название группы</Label>

            <Input id="edit-group-name" disabled={!isOwner} {...register('name')} />

            {errors.name ? <p className="text-xs text-[#111111]">{errors.name.message}</p> : null}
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
              {...register('description')}
            />

            {errors.description ? (
              <p className="text-xs text-[#111111]">{errors.description.message}</p>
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
                  <RefreshCw className="h-3.5 w-3.5" />

                  {rotateInvite.isPending ? 'Обновляем...' : 'Обновить ссылку'}
                </Button>

                <span className="text-xs text-[#71717A]">Старая ссылка перестанет работать</span>
              </div>
            ) : null}
          </div>

          {updateGroup.error || rotateInvite.error ? (
            <div
              role="alert"
              className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
            >
              {(updateGroup.error ?? rotateInvite.error)?.message}
            </div>
          ) : null}

          <DialogFooter className="pt-2">
            <Button type="button" variant="ghost" onClick={handleClose}>
              {isOwner ? 'Отмена' : 'Закрыть'}
            </Button>

            {isOwner ? (
              <Button type="submit" disabled={updateGroup.isPending}>
                {updateGroup.isPending ? 'Сохраняем...' : 'Сохранить изменения'}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
