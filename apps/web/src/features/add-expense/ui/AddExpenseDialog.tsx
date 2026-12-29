'use client';

import { type ChangeEvent, type FC, type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { z } from 'zod';

import {
  CATEGORY_META,
  type CreateExpensePayload,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseOperationDto,
  type GroupMemberDto,
  type SplitMode,
  useAddExpense,
  useUpdateExpense,
} from '~/shared/api/groups';
import {
  formatKopecksForInput,
  formatRub,
  parseRubToKopecks,
  parseRubToKopecksAllowZero,
  parseRubToKopecksDetailed,
} from '~/shared/lib/money';
import { cn } from '~/shared/lib/utils';
import { Button } from '~/shared/ui/button';
import { Checkbox } from '~/shared/ui/checkbox';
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

const SPLIT_MODE_OPTIONS: ReadonlyArray<{ value: SplitMode; label: string }> = [
  { value: 'equal', label: 'Поровну' },
  { value: 'manual', label: 'Вручную' },
];

type ExpenseFormValues = {
  title: string;
  amountRub: string;
  category: ExpenseCategory;
  paidByUserId: string;
  splitMode: SplitMode;
  selectedIds: string[];
  manualAmounts: Record<string, string>;
};

function createExpenseSchema(members: GroupMemberDto[]) {
  const memberIds = new Set(members.map((m) => m.userId));

  return z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'Введите название расхода')
        .max(120, 'Не длиннее 120 символов'),
      amountRub: z.string(),
      category: z.enum(EXPENSE_CATEGORIES, {
        errorMap: () => ({ message: 'Выберите категорию' }),
      }),
      paidByUserId: z
        .string()
        .min(1, 'Выберите, кто заплатил')
        .refine((val) => memberIds.has(val), 'Выберите участника группы'),
      splitMode: z.enum(['equal', 'manual']),
      selectedIds: z
        .array(z.string())
        .min(1, 'Выберите хотя бы одного участника')
        .refine((ids) => ids.every((id) => memberIds.has(id)), 'Выберите участников группы'),
      manualAmounts: z.record(z.string(), z.string()),
    })
    .superRefine((data, ctx) => {
      const amountResult = parseRubToKopecksDetailed(data.amountRub);
      if (!amountResult.ok) {
        const message =
          amountResult.reason === 'empty'
            ? 'Введите сумму расхода'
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

      if (data.splitMode !== 'manual' || data.selectedIds.length === 0) {
        return;
      }

      let sumKopecks = 0;
      let allSharesValid = true;

      for (const userId of data.selectedIds) {
        const raw = (data.manualAmounts[userId] ?? '').trim();
        if (raw === '') {
          continue;
        }
        const shareResult = parseRubToKopecksDetailed(raw, { allowZero: true });
        if (!shareResult.ok) {
          allSharesValid = false;
          const message =
            shareResult.reason === 'too_large'
              ? 'Доля не может превышать 10\u00A0000\u00A0000\u00A0₽'
              : 'Укажите корректную сумму';
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['manualAmounts', userId],
            message,
          });
        } else {
          sumKopecks += shareResult.kopecks;
        }
      }

      if (amountResult.ok && allSharesValid && sumKopecks !== amountResult.kopecks) {
        const diff = amountResult.kopecks - sumKopecks;
        const message =
          diff > 0
            ? `Осталось распределить ${formatRub(diff)}`
            : `Превышение на ${formatRub(Math.abs(diff))}`;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['splitMode'],
          message,
        });
      }
    });
}

function buildExpenseDefaults(
  members: GroupMemberDto[],
  currentUserId: string,
  editingExpense: ExpenseOperationDto | null
): ExpenseFormValues {
  if (editingExpense) {
    const shareIds =
      editingExpense.splitMode === 'equal'
        ? editingExpense.shares.map((s) => s.userId)
        : editingExpense.shares.filter((s) => s.amountKopecks > 0).map((s) => s.userId);
    const activeSet = new Set(shareIds);
    const orderedActiveIds = members.map((m) => m.userId).filter((id) => activeSet.has(id));

    const manualAmounts: Record<string, string> = {};
    for (const member of members) {
      const found = editingExpense.shares.find((s) => s.userId === member.userId);
      manualAmounts[member.userId] =
        found && activeSet.has(member.userId) ? formatKopecksForInput(found.amountKopecks) : '';
    }

    return {
      title: editingExpense.title,
      amountRub: formatKopecksForInput(editingExpense.amountKopecks),
      category: editingExpense.category,
      paidByUserId: editingExpense.paidByUserId,
      splitMode: editingExpense.splitMode,
      selectedIds: orderedActiveIds,
      manualAmounts,
    };
  }

  const defaultPayer = members.some((m) => m.userId === currentUserId)
    ? currentUserId
    : (members[0]?.userId ?? '');

  const manualAmounts: Record<string, string> = {};
  for (const member of members) {
    manualAmounts[member.userId] = '';
  }

  return {
    title: '',
    amountRub: '',
    category: 'food',
    paidByUserId: defaultPayer,
    splitMode: 'equal',
    selectedIds: members.map((m) => m.userId),
    manualAmounts,
  };
}

type AddExpenseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  members: GroupMemberDto[];
  currentUserId: string;
  editingExpense?: ExpenseOperationDto | null;
};

export const AddExpenseDialog: FC<AddExpenseDialogProps> = ({
  open,
  onOpenChange,
  groupId,
  members,
  currentUserId,
  editingExpense = null,
}) => {
  const addExpense = useAddExpense(groupId);
  const updateExpense = useUpdateExpense(groupId);
  const resetAddError = addExpense.reset;
  const resetUpdateError = updateExpense.reset;
  const wasOpenRef = useRef(false);

  const schema = useMemo(() => createExpenseSchema(members), [members]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    clearErrors,
    formState: { errors, isSubmitted },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(schema),
    defaultValues: buildExpenseDefaults(members, currentUserId, editingExpense),
  });

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    resetAddError();
    resetUpdateError();
    reset(buildExpenseDefaults(members, currentUserId, editingExpense));
  }, [open, members, currentUserId, editingExpense, reset, resetAddError, resetUpdateError]);

  const amountRub = watch('amountRub');
  const splitMode = watch('splitMode');
  const selectedIds = watch('selectedIds');
  const manualAmounts = watch('manualAmounts');

  const totalKopecks = parseRubToKopecks(amountRub) ?? 0;

  const manualSumKopecks = selectedIds.reduce((sum, id) => {
    const raw = (manualAmounts[id] ?? '').trim();
    if (raw === '') return sum;
    const parsed = parseRubToKopecksAllowZero(raw);
    return sum + (parsed ?? 0);
  }, 0);

  const remainingKopecks = totalKopecks - manualSumKopecks;
  const equalPerPersonKopecks =
    selectedIds.length > 0 && totalKopecks > 0 ? Math.floor(totalKopecks / selectedIds.length) : 0;
  const equalRemainder =
    selectedIds.length > 0 && totalKopecks > 0 ? totalKopecks % selectedIds.length : 0;

  const isPending = addExpense.isPending || updateExpense.isPending;
  const serverError = addExpense.error?.message ?? updateExpense.error?.message ?? null;

  const handleDismissServerError = () => {
    resetAddError();
    resetUpdateError();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (isPending && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleClose = () => handleOpenChange(false);

  const handleToggleMember = (userId: string) => {
    const isCurrentlySelected = selectedIds.includes(userId);
    if (isCurrentlySelected) {
      const nextIds = selectedIds.filter((id) => id !== userId);
      setValue('selectedIds', nextIds, { shouldDirty: true, shouldValidate: isSubmitted });
      setValue(`manualAmounts.${userId}`, '', { shouldDirty: true });
      clearErrors([`manualAmounts.${userId}`, 'splitMode']);
      return;
    }

    const nextSet = new Set([...selectedIds, userId]);
    const orderedIds = members.map((m) => m.userId).filter((id) => nextSet.has(id));
    setValue('selectedIds', orderedIds, { shouldDirty: true, shouldValidate: isSubmitted });
    clearErrors(['selectedIds', 'splitMode']);
  };

  const handleManualInputChange = (userId: string, value: string) => {
    setValue(`manualAmounts.${userId}`, value, {
      shouldDirty: true,
      shouldValidate: isSubmitted,
    });
    clearErrors('splitMode');
  };

  const handleSplitModeChange = (next: SplitMode) => {
    setValue('splitMode', next, { shouldDirty: true });
    clearErrors(['splitMode', 'manualAmounts']);
  };

  const handleSplitModeKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowUp'
    ) {
      return;
    }
    e.preventDefault();
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const nextIndex =
      (currentIndex + delta + SPLIT_MODE_OPTIONS.length) % SPLIT_MODE_OPTIONS.length;
    const nextOption = SPLIT_MODE_OPTIONS[nextIndex];
    if (nextOption) {
      handleSplitModeChange(nextOption.value);
      const buttons =
        e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      buttons?.[nextIndex]?.focus();
    }
  };

  const onSubmit = (values: ExpenseFormValues) => {
    if (isPending) return;

    const amountKopecks = parseRubToKopecks(values.amountRub);
    if (amountKopecks === null) return;

    let payload: CreateExpensePayload;

    if (values.splitMode === 'equal') {
      payload = {
        title: values.title,
        category: values.category,
        amountKopecks,
        paidByUserId: values.paidByUserId,
        splitMode: 'equal',
        participantIds: values.selectedIds,
      };
    } else {
      const shares = values.selectedIds.map((userId) => {
        const raw = (values.manualAmounts[userId] ?? '').trim();
        const kopecks = raw === '' ? 0 : (parseRubToKopecksAllowZero(raw) ?? 0);
        return { userId, amountKopecks: kopecks };
      });
      payload = {
        title: values.title,
        category: values.category,
        amountKopecks,
        paidByUserId: values.paidByUserId,
        splitMode: 'manual',
        shares,
      };
    }

    if (editingExpense) {
      updateExpense.mutate(
        { expenseId: editingExpense.id, payload },
        { onSuccess: () => onOpenChange(false) }
      );
      return;
    }

    addExpense.mutate(payload, {
      onSuccess: () => onOpenChange(false),
    });
  };

  let checkedIndexCounter = 0;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isPending} className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{editingExpense ? 'Редактировать расход' : 'Новый расход'}</DialogTitle>

          <DialogDescription className="sr-only">
            Укажите сумму в рублях, плательщика и способ деления между участниками группы
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="expense-title">Название</Label>

            <Input
              id="expense-title"
              placeholder="Например, Ужин или Такси до вокзала"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'expense-title-error' : undefined}
              {...register('title')}
            />

            {errors.title ? (
              <p id="expense-title-error" role="alert" className="text-xs text-[#111111]">
                {errors.title.message}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">Сумма, ₽</Label>

              <Input
                id="expense-amount"
                inputMode="decimal"
                placeholder="1 500"
                className="tabular-nums"
                aria-invalid={Boolean(errors.amountRub)}
                aria-describedby={errors.amountRub ? 'expense-amount-error' : undefined}
                {...register('amountRub')}
              />

              {errors.amountRub ? (
                <p id="expense-amount-error" role="alert" className="text-xs text-[#111111]">
                  {errors.amountRub.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-category">Категория</Label>

              <Controller
                control={control}
                name="category"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="expense-category"
                      className="w-full"
                      aria-invalid={Boolean(errors.category)}
                      aria-describedby={errors.category ? 'expense-category-error' : undefined}
                    >
                      <SelectValue placeholder="Выберите категорию" />
                    </SelectTrigger>

                    <SelectContent>
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {CATEGORY_META[cat].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />

              {errors.category ? (
                <p id="expense-category-error" role="alert" className="text-xs text-[#111111]">
                  {errors.category.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="expense-payer">Кто заплатил</Label>

            <Controller
              control={control}
              name="paidByUserId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger
                    id="expense-payer"
                    className="w-full"
                    aria-invalid={Boolean(errors.paidByUserId)}
                    aria-describedby={errors.paidByUserId ? 'expense-payer-error' : undefined}
                  >
                    <SelectValue placeholder="Выберите участника" />
                  </SelectTrigger>

                  <SelectContent>
                    {members.map((member) => (
                      <SelectItem key={member.userId} value={member.userId}>
                        {member.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />

            {errors.paidByUserId ? (
              <p id="expense-payer-error" role="alert" className="text-xs text-[#111111]">
                {errors.paidByUserId.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2.5">
            <span
              id="expense-split-mode-label"
              className="block text-sm leading-none font-medium select-none"
            >
              Как разделить
            </span>

            <div
              role="radiogroup"
              aria-labelledby="expense-split-mode-label"
              className="grid w-full grid-cols-2 rounded-lg bg-[#F4F4F5] p-1"
            >
              {SPLIT_MODE_OPTIONS.map((option, index) => {
                const isActive = splitMode === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => handleSplitModeChange(option.value)}
                    onKeyDown={(e) => handleSplitModeKeyDown(e, index)}
                    className={cn(
                      'cursor-pointer rounded-md px-2.5 py-1 text-sm font-medium whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]',
                      isActive
                        ? 'bg-white text-[#111111] shadow-xs'
                        : 'text-[#71717A] hover:text-[#111111]'
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="divide-y divide-[#E4E4E7] rounded-xl border border-[#E4E4E7] bg-white">
              {members.map((member) => {
                const isChecked = selectedIds.includes(member.userId);
                const memberShareError = errors.manualAmounts?.[member.userId]?.message;
                const memberShareErrorId = `expense-share-error-${member.userId}`;
                const equalShareKopecks =
                  isChecked && totalKopecks > 0
                    ? equalPerPersonKopecks + (checkedIndexCounter < equalRemainder ? 1 : 0)
                    : 0;
                if (isChecked) {
                  checkedIndexCounter += 1;
                }

                const handleMemberClick = () => handleToggleMember(member.userId);
                const handleInput = (e: ChangeEvent<HTMLInputElement>) =>
                  handleManualInputChange(member.userId, e.target.value);

                return (
                  <div key={member.userId} className="px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm">
                        <Checkbox checked={isChecked} onCheckedChange={handleMemberClick} />

                        <span
                          className={cn(
                            'truncate',
                            isChecked ? 'font-medium text-[#111111]' : 'text-[#71717A]'
                          )}
                        >
                          {member.name}
                        </span>
                      </label>

                      {splitMode === 'equal' ? (
                        <span className="shrink-0 text-xs font-medium tabular-nums text-[#71717A]">
                          {isChecked && totalKopecks > 0
                            ? formatRub(equalShareKopecks)
                            : '0\u00A0₽'}
                        </span>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Input
                            inputMode="decimal"
                            placeholder="0"
                            disabled={!isChecked}
                            aria-label={`Доля для ${member.name}`}
                            aria-invalid={Boolean(memberShareError)}
                            aria-describedby={memberShareError ? memberShareErrorId : undefined}
                            value={manualAmounts[member.userId] ?? ''}
                            onChange={handleInput}
                            className="h-8 w-24 text-right text-sm tabular-nums disabled:bg-[#FAFAFA] disabled:text-[#A1A1AA]"
                          />

                          <span className="text-xs text-[#71717A]">₽</span>
                        </div>
                      )}
                    </div>

                    {splitMode === 'manual' && memberShareError ? (
                      <p
                        id={memberShareErrorId}
                        role="alert"
                        className="mt-1 text-right text-xs text-[#111111]"
                      >
                        {memberShareError}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {errors.selectedIds ? (
              <p role="alert" className="text-xs text-[#111111]">
                {errors.selectedIds.message}
              </p>
            ) : null}

            {splitMode === 'equal' && equalRemainder > 0 ? (
              <p className="text-xs tabular-nums text-[#71717A]">
                +0,01&nbsp;₽{' '}
                {equalRemainder === 1 ? 'первому участнику' : `первым ${equalRemainder} участникам`}{' '}
                при округлении копеек
              </p>
            ) : null}

            {splitMode === 'manual' ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs tabular-nums text-[#52525B]">
                  {remainingKopecks === 0 && totalKopecks > 0 ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#111111]" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-[#71717A]" />
                  )}

                  <span>
                    Распределено {formatRub(manualSumKopecks)} из {formatRub(totalKopecks)} ·{' '}
                    {remainingKopecks === 0 && totalKopecks > 0
                      ? 'Сходится'
                      : remainingKopecks >= 0
                        ? `Осталось распределить ${formatRub(remainingKopecks)}`
                        : `Превышение на ${formatRub(Math.abs(remainingKopecks))}`}
                  </span>
                </div>

                {errors.splitMode ? (
                  <p role="alert" className="text-xs text-[#111111]">
                    {errors.splitMode.message}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {serverError ? (
            <InlineErrorBanner message={serverError} onDismiss={handleDismissServerError} />
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose} disabled={isPending}>
              Отмена
            </Button>

            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isPending
                ? 'Сохраняем...'
                : editingExpense
                  ? 'Сохранить изменения'
                  : 'Сохранить расход'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
