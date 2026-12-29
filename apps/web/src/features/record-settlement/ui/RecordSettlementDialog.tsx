'use client';

import { type ChangeEvent, type FC, type FormEvent, useEffect, useState } from 'react';

import {
  type GroupMemberDto,
  type SuggestedTransferDto,
  useAddSettlement,
} from '~/shared/api/groups';
import { formatRub, parseRubToKopecks } from '~/shared/lib/money';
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
  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (prefill) {
      setFromUserId(prefill.fromUserId);
      setToUserId(prefill.toUserId);
      setAmountInput(String(prefill.amountKopecks / 100));
      setNote('');
      return;
    }
    setFromUserId(members[0]?.userId ?? '');
    setToUserId(members[1]?.userId ?? members[0]?.userId ?? '');
    setAmountInput('');
    setNote('');
  }, [open, prefill, members]);

  const fromName = members.find((m) => m.userId === fromUserId)?.name ?? 'Участник';
  const toName = members.find((m) => m.userId === toUserId)?.name ?? 'Участник';

  const handleAmountChange = (e: ChangeEvent<HTMLInputElement>) => setAmountInput(e.target.value);
  const handleNoteChange = (e: ChangeEvent<HTMLInputElement>) => setNote(e.target.value);
  const handleClose = () => onOpenChange(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      setFormError('Отправитель и получатель должны отличаться');
      return;
    }

    const amountKopecks = parseRubToKopecks(amountInput);
    if (amountKopecks === null || amountKopecks <= 0) {
      setFormError('Укажите корректную сумму перевода больше 0');
      return;
    }

    addSettlement.mutate(
      {
        fromUserId,
        toUserId,
        amountKopecks,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err) => setFormError(err.message),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Отметить перевод</DialogTitle>

          <DialogDescription>
            Сервис не переводит деньги — вы просто фиксируете уже сделанный возврат долга.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settle-from">Кто перевёл</Label>

              <Select value={fromUserId} onValueChange={setFromUserId}>
                <SelectTrigger id="settle-from" className="w-full">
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settle-to">Кому</Label>

              <Select value={toUserId} onValueChange={setToUserId}>
                <SelectTrigger id="settle-to" className="w-full">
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
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-amount">Сумма перевода, ₽</Label>

            <Input
              id="settle-amount"
              inputMode="decimal"
              placeholder="2 000"
              className="tabular-nums"
              value={amountInput}
              onChange={handleAmountChange}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-note">
              Комментарий <span className="font-normal text-[#71717A]">(необязательно)</span>
            </Label>

            <Input
              id="settle-note"
              placeholder="Например, перевод по СБП"
              value={note}
              onChange={handleNoteChange}
            />
          </div>

          <div className="rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]">
            После сохранения балансы участников ({fromName} и {toName}) пересчитаются, а общая сумма
            расходов поездки ({formatRub(totalExpensesKopecks)}) не изменится.
          </div>

          {formError ? (
            <div className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]">
              {formError}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose}>
              Отмена
            </Button>

            <Button type="submit" disabled={addSettlement.isPending}>
              {addSettlement.isPending ? 'Сохраняем...' : 'Подтвердить перевод'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
