'use client';

import { type FC, type KeyboardEvent, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowLeftRight,
  Car,
  CheckCircle2,
  Home,
  Pencil,
  Plus,
  Receipt,
  Settings,
  Sparkles,
  Ticket,
  Trash2,
  UserPlus,
  Utensils,
} from 'lucide-react';

import { BalancePill, CategoryBadge } from '~/entities/ledger';
import { AddExpenseDialog } from '~/features/add-expense';
import { GroupSettingsDialog, InviteDialog } from '~/features/group-settings';
import { RecordSettlementDialog } from '~/features/record-settlement';
import {
  CATEGORY_META,
  type ExpenseCategory,
  type ExpenseOperationDto,
  type SuggestedTransferDto,
  useDeleteExpense,
  useDeleteSettlement,
  useGroupDetail,
} from '~/shared/api/groups';
import { formatRub } from '~/shared/lib/money';
import { cn } from '~/shared/lib/utils';
import { Button } from '~/shared/ui/button';

type GroupLedgerWidgetProps = {
  groupId: string;
  currentUserId: string;
};

type OperationFilter = 'all' | 'expense' | 'settlement';

const OPERATION_FILTER_OPTIONS: ReadonlyArray<{ value: OperationFilter; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'expense', label: 'Расходы' },
  { value: 'settlement', label: 'Переводы' },
];

function pluralizeTransfers(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} перевод`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${count} перевода`;
  return `${count} переводов`;
}

function renderCategoryIcon(category: ExpenseCategory) {
  switch (category) {
    case 'food':
      return <Utensils className="h-4 w-4 text-[#111111]" />;
    case 'tickets':
      return <Ticket className="h-4 w-4 text-[#111111]" />;
    case 'transport':
      return <Car className="h-4 w-4 text-[#111111]" />;
    case 'lodging':
      return <Home className="h-4 w-4 text-[#111111]" />;
    case 'entertainment':
      return <Sparkles className="h-4 w-4 text-[#111111]" />;
    default:
      return <Receipt className="h-4 w-4 text-[#111111]" />;
  }
}

export const GroupLedgerWidget: FC<GroupLedgerWidgetProps> = ({ groupId, currentUserId }) => {
  const { data, isLoading, error } = useGroupDetail(groupId);
  const deleteExpense = useDeleteExpense(groupId);
  const deleteSettlement = useDeleteSettlement(groupId);

  const [filter, setFilter] = useState<OperationFilter>('all');
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseOperationDto | null>(null);
  const [settlementDialogOpen, setSettlementDialogOpen] = useState(false);
  const [settlementPrefill, setSettlementPrefill] = useState<SuggestedTransferDto | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleAddExpenseClick = () => {
    setEditingExpense(null);
    setExpenseDialogOpen(true);
  };

  const handleEditExpenseClick = (expense: ExpenseOperationDto) => {
    setEditingExpense(expense);
    setExpenseDialogOpen(true);
  };

  const handleSettleSuggested = (transfer: SuggestedTransferDto) => {
    setSettlementPrefill(transfer);
    setSettlementDialogOpen(true);
  };

  const handleSettleManual = () => {
    setSettlementPrefill(null);
    setSettlementDialogOpen(true);
  };

  const handleOpenInvite = () => setInviteOpen(true);
  const handleOpenSettings = () => setSettingsOpen(true);

  const handleFilterKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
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
      (currentIndex + delta + OPERATION_FILTER_OPTIONS.length) % OPERATION_FILTER_OPTIONS.length;
    const nextOption = OPERATION_FILTER_OPTIONS[nextIndex];
    if (nextOption) {
      setFilter(nextOption.value);
      const buttons =
        e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      buttons?.[nextIndex]?.focus();
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1120px] space-y-6 px-4 py-8 sm:px-6">
        <div className="h-16 animate-pulse rounded-2xl border border-[#E4E4E7] bg-white" />

        <div className="h-36 animate-pulse rounded-2xl border border-[#E4E4E7] bg-white" />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-2xl border border-[#E4E4E7] bg-white lg:col-span-7" />

          <div className="h-64 animate-pulse rounded-2xl border border-[#E4E4E7] bg-white lg:col-span-5" />
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-[1120px] px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#111111]">Группа недоступна</h1>

          <p className="mt-2 text-sm text-[#71717A]">
            {error?.message ?? 'Возможно, вы не являетесь участником этой группы.'}
          </p>

          <Button asChild variant="outline" className="mt-5">
            <Link href="/groups">Вернуться к группам</Link>
          </Button>
        </div>
      </main>
    );
  }

  const myBalance = data.balances.find((b) => b.userId === currentUserId)?.netBalanceKopecks ?? 0;

  const filteredOperations = data.operations.filter((op) =>
    filter === 'all' ? true : op.type === filter
  );

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-9">
      <div className="mb-3 sm:hidden">
        <Link
          href="/groups"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#71717A] hover:text-[#111111]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Группы
        </Link>
      </div>

      {/* Group header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#111111] sm:text-3xl">{data.group.name}</h1>

          {data.group.description ? (
            <p className="mt-1 text-sm text-[#71717A]">{data.group.description}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {data.members.map((member) => (
              <span
                key={member.userId}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-white px-2.5 py-1 text-xs font-medium text-[#111111]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#111111]" />

                {member.name}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={handleOpenSettings} className="bg-white">
            <Settings className="h-4 w-4" />
            Настройки
          </Button>

          <Button type="button" variant="outline" onClick={handleOpenInvite} className="bg-white">
            <UserPlus className="h-4 w-4" />
            Пригласить
          </Button>

          <Button type="button" onClick={handleAddExpenseClick} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" />
            Добавить расход
          </Button>
        </div>
      </div>

      {/* Summary card */}
      <section className="mb-6 rounded-2xl border border-[#E4E4E7] bg-white p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium text-[#71717A]">Всего потрачено</p>

            <p className="mt-1.5 text-2xl font-bold tabular-nums text-[#111111] sm:text-3xl">
              {formatRub(data.summary.totalExpensesKopecks)}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-[#71717A]">Ваш баланс</p>

            <div className="mt-1.5 flex items-center gap-2.5">
              <span className="text-2xl font-bold tabular-nums text-[#111111] sm:text-3xl">
                {formatRub(myBalance, { showSign: myBalance !== 0 })}
              </span>

              <span className="rounded-md bg-[#F4F4F5] px-2 py-0.5 text-xs font-medium text-[#71717A]">
                {myBalance === 0 ? 'В расчёте' : myBalance > 0 ? 'Вам должны' : 'Вы должны'}
              </span>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[#71717A]">Осталось переводов</p>

            <div className="mt-1.5 flex items-center gap-2">
              {data.transfers.length === 0 ? (
                <>
                  <span className="text-2xl font-bold tabular-nums text-[#111111] sm:text-3xl">
                    0
                  </span>

                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#71717A]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#111111]" />
                    Все квиты
                  </span>
                </>
              ) : (
                <span className="text-2xl font-bold tabular-nums text-[#111111] sm:text-3xl">
                  {pluralizeTransfers(data.transfers.length)}
                </span>
              )}
            </div>
          </div>
        </div>

        {data.categoryBreakdown.length > 0 ? (
          <div className="mt-5 border-t border-[#F4F4F5] pt-5">
            <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-[#F4F4F5]">
              {data.categoryBreakdown.map((item) => (
                <div
                  key={item.category}
                  style={{
                    flexGrow: Math.max(item.totalKopecks, 1),
                    flexBasis: 0,
                    backgroundColor: CATEGORY_META[item.category]?.shade ?? '#71717A',
                  }}
                  title={`${item.label}: ${formatRub(item.totalKopecks)} (${item.sharePercent}%)`}
                />
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#71717A]">
              {data.categoryBreakdown.map((item) => (
                <span key={item.category} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: CATEGORY_META[item.category]?.shade ?? '#71717A' }}
                  />

                  <span>{item.label}</span>

                  <span className="font-semibold text-[#111111]">
                    {formatRub(item.totalKopecks)}
                  </span>

                  <span>({Math.round(item.sharePercent)}%)</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Main 2-column ledger */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Operations history */}
        <section className="rounded-2xl border border-[#E4E4E7] bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-5 py-4">
            <h2 className="text-base font-semibold text-[#111111]">История операций</h2>

            <div
              role="radiogroup"
              aria-label="Фильтр операций"
              className="inline-flex items-center rounded-lg bg-[#F4F4F5] p-1"
            >
              {OPERATION_FILTER_OPTIONS.map((option, index) => {
                const isActive = filter === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setFilter(option.value)}
                    onKeyDown={(e) => handleFilterKeyDown(e, index)}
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
          </div>

          {deleteExpense.error || deleteSettlement.error ? (
            <div
              role="alert"
              className="mx-5 mt-3 rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
            >
              {(deleteExpense.error ?? deleteSettlement.error)?.message}
            </div>
          ) : null}

          {filteredOperations.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[#111111]">
                {filter === 'settlement' ? 'Записанных переводов пока нет' : 'Расходов пока нет'}
              </p>

              <p className="mt-1 text-xs text-[#71717A]">
                {filter === 'settlement'
                  ? 'Когда кто-то вернёт долг, отметьте перевод в блоке «Кому перевести».'
                  : 'Добавьте первый расход, чтобы рассчитать балансы участников.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F4F4F5]">
              {filteredOperations.map((op) => {
                if (op.type === 'settlement') {
                  const handleDeleteSettle = () => deleteSettlement.mutate(op.id);

                  return (
                    <li
                      key={`s-${op.id}`}
                      className="flex items-start justify-between gap-3 px-5 py-4"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#FAFAFA]">
                          <ArrowLeftRight className="h-4 w-4 text-[#111111]" />
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111111]">
                            Возврат долга · {op.fromUserName} → {op.toUserName}
                          </p>

                          <p className="mt-0.5 text-xs text-[#71717A]">
                            {op.note ? `${op.note} · ` : ''}
                            отметил {op.recordedByUserName}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums text-[#111111]">
                          {formatRub(op.amountKopecks)}
                        </span>

                        {op.canDelete ? (
                          <button
                            type="button"
                            onClick={handleDeleteSettle}
                            disabled={deleteSettlement.isPending}
                            aria-label="Удалить перевод"
                            className="cursor-pointer rounded-md p-2 text-[#A1A1AA] hover:bg-[#F4F4F5] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                }

                const splitDetails =
                  op.splitMode === 'equal'
                    ? `поровну: ${op.shares.map((s) => s.userName).join(', ')}`
                    : `вручную: ${op.shares
                        .map((s) => `${s.userName} ${formatRub(s.amountKopecks)}`)
                        .join(', ')}`;

                const handleEdit = () => handleEditExpenseClick(op);
                const handleDelete = () => deleteExpense.mutate(op.id);

                return (
                  <li
                    key={`e-${op.id}`}
                    className="flex items-start justify-between gap-3 px-5 py-4"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#FAFAFA]">
                        {renderCategoryIcon(op.category)}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#111111]">{op.title}</span>

                          <CategoryBadge category={op.category} />
                        </div>

                        <p className="mt-0.5 text-xs leading-relaxed text-[#71717A]">
                          {op.paidByUserName} заплатил · {splitDetails}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1 text-sm font-semibold tabular-nums text-[#111111]">
                        {formatRub(op.amountKopecks)}
                      </span>

                      {op.canDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={handleEdit}
                            aria-label={`Редактировать «${op.title}»`}
                            className="cursor-pointer rounded-md p-2 text-[#A1A1AA] hover:bg-[#F4F4F5] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={handleDelete}
                            disabled={deleteExpense.isPending}
                            aria-label={`Удалить «${op.title}»`}
                            className="cursor-pointer rounded-md p-2 text-[#A1A1AA] hover:bg-[#F4F4F5] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Suggested transfers + Participant balances */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-[#E4E4E7] bg-white p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#111111]">Кому перевести</h2>

              {data.members.length >= 2 ? (
                <button
                  type="button"
                  onClick={handleSettleManual}
                  className="text-xs font-medium text-[#71717A] underline-offset-4 hover:text-[#111111] hover:underline cursor-pointer"
                >
                  Записать вручную
                </button>
              ) : null}
            </div>

            {data.transfers.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl border border-[#F4F4F5] bg-[#FAFAFA] px-4 py-8 text-center">
                <CheckCircle2 className="h-7 w-7 text-[#111111]" />

                <p className="mt-2.5 text-sm font-semibold text-[#111111]">Все в расчёте</p>

                <p className="mt-0.5 text-xs text-[#71717A]">Долгов в группе не осталось</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {data.transfers.map((transfer) => {
                  const handleClick = () => handleSettleSuggested(transfer);

                  return (
                    <li
                      key={`${transfer.fromUserId}-${transfer.toUserId}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#111111]">
                          {transfer.fromUserName} → {transfer.toUserName}
                        </p>

                        <p className="mt-0.5 text-base font-bold tabular-nums text-[#111111]">
                          {formatRub(transfer.amountKopecks)}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleClick}
                        className="bg-white hover:bg-[#F4F4F5]"
                      >
                        Отметить перевод
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-[#E4E4E7] bg-white">
            <div className="border-b border-[#E4E4E7] px-5 py-4">
              <h2 className="text-base font-semibold text-[#111111]">Балансы участников</h2>
            </div>

            <ul className="divide-y divide-[#F4F4F5]">
              {data.balances.map((member) => {
                const initial = member.name.trim().charAt(0).toUpperCase() || 'U';
                const parts: string[] = [
                  `оплатил ${formatRub(member.paidKopecks)}`,
                  `доля ${formatRub(member.shareKopecks)}`,
                ];
                if (member.settledOutKopecks > 0) {
                  parts.push(`отдал ${formatRub(member.settledOutKopecks)}`);
                }
                if (member.settledInKopecks > 0) {
                  parts.push(`получил ${formatRub(member.settledInKopecks)}`);
                }

                return (
                  <li
                    key={member.userId}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E4E4E7] bg-[#FAFAFA] text-xs font-semibold text-[#111111]">
                        {initial}
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111111]">
                          {member.name}

                          {member.userId === currentUserId ? (
                            <span className="ml-1.5 text-xs font-normal text-[#71717A]">(вы)</span>
                          ) : null}
                        </p>

                        <p className="mt-0.5 text-xs tabular-nums text-[#71717A]">
                          {parts.join(' · ')}
                        </p>
                      </div>
                    </div>

                    <BalancePill balanceKopecks={member.netBalanceKopecks} />
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <AddExpenseDialog
        open={expenseDialogOpen}
        onOpenChange={setExpenseDialogOpen}
        groupId={groupId}
        members={data.members}
        currentUserId={currentUserId}
        editingExpense={editingExpense}
      />

      <RecordSettlementDialog
        open={settlementDialogOpen}
        onOpenChange={setSettlementDialogOpen}
        groupId={groupId}
        members={data.members}
        totalExpensesKopecks={data.summary.totalExpensesKopecks}
        prefill={settlementPrefill}
      />

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        groupId={groupId}
        groupName={data.group.name}
        inviteToken={data.group.inviteToken}
        myRole={data.group.myRole}
      />

      <GroupSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        groupId={groupId}
        initialName={data.group.name}
        initialDescription={data.group.description}
        inviteToken={data.group.inviteToken}
        myRole={data.group.myRole}
      />
    </main>
  );
};
