'use client';

import type { FC } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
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

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateGroupValues>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '', description: '' },
  });

  const handleDialogChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset();
      createGroup.reset();
    }
    onOpenChange(nextOpen);
  };

  const handleClose = () => {
    handleDialogChange(false);
  };

  const handleFormSubmit = (values: CreateGroupValues) => {
    createGroup.mutate(
      {
        name: values.name,
        description: values.description || undefined,
      },
      {
        onSuccess: (res) => {
          reset();
          onOpenChange(false);
          router.push(`/groups/${res.group.id}`);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Новая группа</DialogTitle>

          <DialogDescription>
            Создайте группу для поездки или встречи и отправьте друзьям ссылку-приглашение.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Название группы</Label>

            <Input
              id="group-name"
              placeholder="Например, Выходные в Минске"
              {...register('name')}
            />

            {errors.name ? <p className="text-xs text-[#111111]">{errors.name.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="group-desc">Описание (необязательно)</Label>

            <Textarea
              id="group-desc"
              rows={3}
              placeholder="Билеты, жильё, общие ужины"
              {...register('description')}
            />

            {errors.description ? (
              <p className="text-xs text-[#111111]">{errors.description.message}</p>
            ) : null}
          </div>

          {createGroup.error ? (
            <div className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]">
              {createGroup.error.message}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose}>
              Отмена
            </Button>

            <Button type="submit" disabled={createGroup.isPending}>
              {createGroup.isPending ? 'Создаём...' : 'Создать группу'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
