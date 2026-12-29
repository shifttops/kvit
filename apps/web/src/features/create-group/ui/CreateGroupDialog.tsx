'use client';

import { type FC, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { z } from 'zod';

import { useCreateGroup } from '~/shared/api/groups';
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
import { InlineErrorBanner } from '~/shared/ui/state-card';
import { Textarea } from '~/shared/ui/textarea';

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(80, 'Не длиннее 80 символов'),
  description: z.string().trim().max(240, 'Не длиннее 240 символов').optional(),
});

type CreateGroupValues = z.infer<typeof createGroupSchema>;

type CreateGroupDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const CreateGroupDialog: FC<CreateGroupDialogProps> = ({ open, onOpenChange }) => {
  const router = useRouter();
  const createGroup = useCreateGroup();
  const resetMutation = createGroup.reset;
  const wasOpenRef = useRef(false);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateGroupValues>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setIsRedirecting(false);
    reset({ name: '', description: '' });
    resetMutation();
  }, [open, reset, resetMutation]);

  const isBusy = createGroup.isPending || isRedirecting;

  const handleDialogChange = (nextOpen: boolean) => {
    if (isBusy && !nextOpen) return;
    if (!nextOpen) {
      setIsRedirecting(false);
      reset();
      resetMutation();
    }
    onOpenChange(nextOpen);
  };

  const handleClose = () => {
    handleDialogChange(false);
  };

  const handleFormSubmit = (values: CreateGroupValues) => {
    if (isBusy) return;
    createGroup.mutate(
      {
        name: values.name,
        description: values.description || undefined,
      },
      {
        onSuccess: (res) => {
          setIsRedirecting(true);
          router.push(`/groups/${res.group.id}`);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogChange}>
      <DialogContent showCloseButton={!isBusy} className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Новая группа</DialogTitle>

          <DialogDescription>
            Создайте группу для поездки или встречи и отправьте друзьям ссылку-приглашение.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Название группы</Label>

            <Input
              id="group-name"
              placeholder="Например, Выходные в Минске"
              disabled={isBusy}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'group-name-error' : undefined}
              {...register('name')}
            />

            {errors.name ? (
              <p id="group-name-error" role="alert" className="text-xs text-[#111111]">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="group-desc">Описание (необязательно)</Label>

            <Textarea
              id="group-desc"
              rows={3}
              placeholder="Билеты, жильё, общие ужины"
              disabled={isBusy}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'group-desc-error' : undefined}
              {...register('description')}
            />

            {errors.description ? (
              <p id="group-desc-error" role="alert" className="text-xs text-[#111111]">
                {errors.description.message}
              </p>
            ) : null}
          </div>

          {createGroup.error ? (
            <InlineErrorBanner
              message={createGroup.error.message}
              onDismiss={() => resetMutation()}
            />
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose} disabled={isBusy}>
              Отмена
            </Button>

            <Button type="submit" disabled={isBusy}>
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isRedirecting
                ? 'Открываем группу...'
                : createGroup.isPending
                  ? 'Создаём...'
                  : 'Создать группу'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
