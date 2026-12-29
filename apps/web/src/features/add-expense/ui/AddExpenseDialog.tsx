'use client';

import {
  type ChangeEvent,
  type FC,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

import {
  CATEGORY_META,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseOperationDto,
  type GroupMemberDto,
  type SplitMode,
  useAddExpense,
  useUpdateExpense,
} from '~/shared/api/groups';
import { formatRub, parseRubToKopecks } from '~/shared/lib/money';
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

const SPLIT_MODE_OPTIONS: ReadonlyArray<{ value: SplitMode; label: string }> = [
  { value: 'equal', label: 'Поровну' },
  { value: 'manual', label: 'Вручную' },
];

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

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [paidByUserId, setPaidByUserId] = useState(currentUserId);
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [manualInputs, setManualInputs] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);

    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountInput(String(editingExpense.amountKopecks / 100));
      setCategory(editingExpense.category);
      setPaidByUserId(editingExpense.paidByUserId);
      setSplitMode(editingExpense.splitMode);
      const activeIds =
        editingExpense.splitMode === 'equal'
          ? editingExpense.shares.map((s) => s.userId)
          : editingExpense.shares.filter((s) => s.amountKopecks > 0).map((s) => s.userId);
      setSelectedIds(activeIds);

      const sharesMap: Record<string, string> = {};
      for (const m of members) {
        const found = editingExpense.shares.find((s) => s.userId === m.userId);
        sharesMap[m.userId] = found ? String(found.amountKopecks / 100) : '';
      }
      setManualInputs(sharesMap);
      return;
    }

    setTitle('');
    setAmountInput('');
    setCategory('food');
    setPaidByUserId(
      members.some((m) => m.userId === currentUserId) ? currentUserId : (members[0]?.userId ?? '')
    );
    setSplitMode('equal');
    setSelectedIds(members.map((m) => m.userId));
    const emptyMap: Record<string, string> = {};
    for (const m of members) emptyMap[m.userId] = '';
    setManualInputs(emptyMap);
  }, [open, editingExpense, members, currentUserId]);

  const totalKopecks = parseRubToKopecks(amountInput) ?? 0;

  const manualSumKopecks = selectedIds.reduce((sum, id) => {
    const parsed = parseRubToKopecks(manualInputs[id] ?? '');
    return sum + (parsed ?? 0);
  }, 0);

  const remainingKopecks = totalKopecks - manualSumKopecks;
  const equalPerPersonKopecks =
    selectedIds.length > 0 && totalKopecks > 0 ? Math.floor(totalKopecks / selectedIds.length) : 0;

  const isPending = addExpense.isPending || updateExpense.isPending;

  const handleToggleMember = (userId: string) => {
    if (selectedIds.includes(userId)) {
      setSelectedIds((prev) => prev.filter((id) => id !== userId));
      setManualInputs((m) => ({ ...m, [userId]: '' }));
    } else {
      setSelectedIds((prev) => [...prev, userId]);
    }
  };

  const handleManualInputChange = (userId: string, value: string) => {
    setManualInputs((prev) => ({ ...prev, [userId]: value }));
    const parsed = parseRubToKopecks(value);
    if (parsed !== null && parsed > 0 && !selectedIds.includes(userId)) {
      setSelectedIds((prev) => [...prev, userId]);
    }
  };

  const handleSplitModeChange = (next: SplitMode) => {
    setSplitMode(next);
    setFormError(null);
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

  const handleTitleChange = (e: ChangeEvent<HTMLInputElement>) => setTitle(e.target.value);
  const handleAmountChange = (e: ChangeEvent<HTMLInputElement>) => setAmountInput(e.target.value);
  const handleCategoryChange = (value: string) => setCategory(value as ExpenseCategory);
  const handleClose = () => onOpenChange(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Укажите название расхода');
      return;
    }

    const amount = parseRubToKopecks(amountInput);
    if (amount === null || amount <= 0) {
      setFormError('Укажите корректную сумму в рублях (больше 0)');
      return;
    }

    if (selectedIds.length === 0) {
      setFormError('Выберите хотя бы одного участника');
      return;
    }

    let payload: Parameters<typeof addExpense.mutate>[0];

    if (splitMode === 'equal') {
      payload = {
        title: trimmedTitle,
        category,
        amountKopecks: amount,
        paidByUserId,
        splitMode: 'equal',
        participantIds: selectedIds,
      };
    } else {
      const shares: Array<{ userId: string; amountKopecks: number }> = [];
      for (const userId of selectedIds) {
        const raw = (manualInputs[userId] ?? '').trim();
        const parsed = raw === '' ? 0 : parseRubToKopecks(raw);
        if (parsed === null) {
          const memberName = members.find((m) => m.userId === userId)?.name ?? 'участника';
          setFormError(`Укажите корректную сумму для ${memberName}`);
          return;
        }
        shares.push({ userId, amountKopecks: parsed });
      }
      const sum = shares.reduce((acc, s) => acc + s.amountKopecks, 0);
      if (sum !== amount) {
        setFormError(
          `Сумма долей (${formatRub(sum)}) должна совпадать с общей суммой (${formatRub(amount)})`
        );
        return;
      }
      payload = {
        title: trimmedTitle,
        category,
        amountKopecks: amount,
        paidByUserId,
        splitMode: 'manual',
        shares,
      };
    }

    if (editingExpense) {
      updateExpense.mutate(
        { expenseId: editingExpense.id, payload },
        {
          onSuccess: () => onOpenChange(false),
          onError: (err) => setFormError(err.message),
        }
      );
      return;
    }

    addExpense.mutate(payload, {
      onSuccess: () => onOpenChange(false),
      onError: (err) => setFormError(err.message),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{editingExpense ? 'Редактировать расход' : 'Новый расход'}</DialogTitle>

          <DialogDescription className="sr-only">
            Укажите сумму в рублях, плательщика и способ деления между участниками группы
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="expense-title">Название</Label>

            <Input
              id="expense-title"
              placeholder="Например, Ужин или Такси до вокзала"
              value={title}
              onChange={handleTitleChange}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">Сумма, ₽</Label>

              <Input
                id="expense-amount"
                inputMode="decimal"
                placeholder="1 500"
                className="tabular-nums"
                value={amountInput}
                onChange={handleAmountChange}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-category">Категория</Label>

              <Select value={category} onValueChange={handleCategoryChange}>
                <SelectTrigger id="expense-category" className="w-full">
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
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="expense-payer">Кто заплатил</Label>

            <Select value={paidByUserId} onValueChange={setPaidByUserId}>
              <SelectTrigger id="expense-payer" className="w-full">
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
          </div>

          <div className="space-y-2.5">
            <Label id="expense-split-mode-label">Как разделить</Label>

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
                const handleMemberClick = () => handleToggleMember(member.userId);
                const handleInput = (e: ChangeEvent<HTMLInputElement>) =>
                  handleManualInputChange(member.userId, e.target.value);

                return (
                  <div
                    key={member.userId}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2.5 text-sm">
                      <Checkbox checked={isChecked} onCheckedChange={handleMemberClick} />

                      <span className={isChecked ? 'font-medium text-[#111111]' : 'text-[#71717A]'}>
                        {member.name}
                      </span>
                    </label>

                    {splitMode === 'equal' ? (
                      <span className="text-xs font-medium tabular-nums text-[#71717A]">
                        {isChecked && totalKopecks > 0
                          ? formatRub(equalPerPersonKopecks)
                          : '0\u00A0₽'}
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Input
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`Доля для ${member.name}`}
                          value={manualInputs[member.userId] ?? ''}
                          onChange={handleInput}
                          className="h-8 w-24 text-right text-sm tabular-nums"
                        />

                        <span className="text-xs text-[#71717A]">₽</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {splitMode === 'manual' ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs tabular-nums text-[#52525B]">
                {remainingKopecks === 0 && totalKopecks > 0 ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#111111]" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#71717A]" />
                )}

                <span>
                  Распределено {formatRub(manualSumKopecks)} из {formatRub(totalKopecks)} · Осталось{' '}
                  {formatRub(remainingKopecks)}
                </span>
              </div>
            ) : null}
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
            >
              {formError}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose}>
              Отмена
            </Button>

            <Button type="submit" disabled={isPending}>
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
