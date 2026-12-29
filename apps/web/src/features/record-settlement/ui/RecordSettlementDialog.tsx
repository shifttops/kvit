'use client';

import { type FC, useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { z } from 'zod';

import {
  type GroupMemberDto,
  type SuggestedTransferDto,
  useAddSettlement,
} from '~/shared/api/groups';
import {
  formatKopecksForInput,
  formatRub,
  parseRubToKopecks,
  parseRubToKopecksDetailed,
} from '~/shared/lib/money';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/shared/ui/select';
import { InlineErrorBanner } from '~/shared/ui/state-card';

const settlementSchema = z
  .object({
    fromUserId: z.string().min(1, 'Выберите отправителя'),
    toUserId: z.string().min(1, 'Выберите получателя'),
    amountRub: z.string(),
    note: z.string().trim().max(200, 'Не длиннее 200 символов'),
  })
  .superRefine((data, ctx) => {
    if (data.fromUserId && data.toUserId && data.fromUserId === data.toUserId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toUserId'],
        message: 'Отправитель и получатель должны отличаться',
      });
    }

    const amountResult = parseRubToKopecksDetailed(data.amountRub);
    if (!amountResult.ok) {
      const message =
        amountResult.reason === 'empty'
          ? 'Введите сумму перевода'
          : amountResult.reason === 'too_large'
            ? 'Сумма не может превышать 10\u00A0000\u00A0000\u00A0₽'
            : amountResult.reason === 'non_positive'
              ? 'Сумма должна быть больше 0'
              : 'Укажите корректную сумму (до 2 знаков после запятой)';
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amountRub'],
        message,
      });
    }
  });

type SettlementFormValues = z.infer<typeof settlementSchema>;

function buildSettlementDefaults(
  members: GroupMemberDto[],
  prefill: SuggestedTransferDto | null
): SettlementFormValues {
  if (prefill) {
    return {
      fromUserId: prefill.fromUserId,
      toUserId: prefill.toUserId,
      amountRub: formatKopecksForInput(prefill.amountKopecks),
      note: '',
    };
  }

  return {
    fromUserId: members[0]?.userId ?? '',
    toUserId: members[1]?.userId ?? members[0]?.userId ?? '',
    amountRub: '',
    note: '',
  };
}

type RecordSettlementDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  members: GroupMemberDto[];
  totalExpensesKopecks: number;
  prefill?: SuggestedTransferDto | null;
};

export const RecordSettlementDialog: FC<RecordSettlementDialogProps> = ({
  open,
  onOpenChange,
  groupId,
  members,
  totalExpensesKopecks,
  prefill = null,
}) => {
  const addSettlement = useAddSettlement(groupId);
  const resetMutationError = addSettlement.reset;
  const wasOpenRef = useRef(false);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<SettlementFormValues>({
    resolver: zodResolver(settlementSchema),
    defaultValues: buildSettlementDefaults(members, prefill),
  });

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    resetMutationError();
    reset(buildSettlementDefaults(members, prefill));
  }, [open, prefill, members, reset, resetMutationError]);

  const fromUserId = watch('fromUserId');
  const toUserId = watch('toUserId');

  const fromName = members.find((m) => m.userId === fromUserId)?.name ?? 'Участник';
  const toName = members.find((m) => m.userId === toUserId)?.name ?? 'Участник';

  const handleOpenChange = (nextOpen: boolean) => {
    if (addSettlement.isPending && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleClose = () => handleOpenChange(false);

  const onSubmit = (values: SettlementFormValues) => {
    if (addSettlement.isPending) return;

    const amountKopecks = parseRubToKopecks(values.amountRub);
    if (amountKopecks === null) return;

    addSettlement.mutate(
      {
        fromUserId: values.fromUserId,
        toUserId: values.toUserId,
        amountKopecks,
        note: values.note || undefined,
      },
      {
        onSuccess: () => onOpenChange(false),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!addSettlement.isPending} className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Отметить перевод</DialogTitle>

          <DialogDescription>
            Сервис не переводит деньги — вы просто фиксируете уже сделанный возврат долга.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settle-from">Кто перевёл</Label>

              <Controller
                control={control}
                name="fromUserId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="settle-from"
                      className="w-full"
                      aria-invalid={Boolean(errors.fromUserId)}
                      aria-describedby={errors.fromUserId ? 'settle-from-error' : undefined}
                    >
                      <SelectValue placeholder="Отправитель" />
                    </SelectTrigger>

                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />

              {errors.fromUserId ? (
                <p id="settle-from-error" role="alert" className="text-xs text-[#111111]">
                  {errors.fromUserId.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settle-to">Кому</Label>

              <Controller
                control={control}
                name="toUserId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="settle-to"
                      className="w-full"
                      aria-invalid={Boolean(errors.toUserId)}
                      aria-describedby={errors.toUserId ? 'settle-to-error' : undefined}
                    >
                      <SelectValue placeholder="Получатель" />
                    </SelectTrigger>

                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />

              {errors.toUserId ? (
                <p id="settle-to-error" role="alert" className="text-xs text-[#111111]">
                  {errors.toUserId.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-amount">Сумма перевода, ₽</Label>

            <Input
              id="settle-amount"
              inputMode="decimal"
              placeholder="2 000"
              className="tabular-nums"
              aria-invalid={Boolean(errors.amountRub)}
              aria-describedby={errors.amountRub ? 'settle-amount-error' : undefined}
              {...register('amountRub')}
            />

            {errors.amountRub ? (
              <p id="settle-amount-error" role="alert" className="text-xs text-[#111111]">
                {errors.amountRub.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-note">
              Комментарий <span className="font-normal text-[#71717A]">(необязательно)</span>
            </Label>

            <Input
              id="settle-note"
              placeholder="Например, перевод по СБП"
              aria-invalid={Boolean(errors.note)}
              aria-describedby={errors.note ? 'settle-note-error' : undefined}
              {...register('note')}
            />

            {errors.note ? (
              <p id="settle-note-error" role="alert" className="text-xs text-[#111111]">
                {errors.note.message}
              </p>
            ) : null}
          </div>

          <div className="rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]">
            После сохранения балансы участников ({fromName} и {toName}) пересчитаются, а общая сумма
            расходов поездки ({formatRub(totalExpensesKopecks)}) не изменится.
          </div>

          {addSettlement.error ? (
            <InlineErrorBanner
              message={addSettlement.error.message}
              onDismiss={() => resetMutationError()}
            />
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={handleClose}
              disabled={addSettlement.isPending}
            >
              Отмена
            </Button>

            <Button type="submit" disabled={addSettlement.isPending}>
              {addSettlement.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {addSettlement.isPending ? 'Сохраняем...' : 'Подтвердить перевод'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
