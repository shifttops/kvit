'use client';

import { type FC, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Link2, Plus, Users } from 'lucide-react';

import { BalancePill } from '~/entities/ledger';
import { CreateGroupDialog } from '~/features/create-group';
import { useGroups } from '~/shared/api/groups';
import { formatRub } from '~/shared/lib/money';
import { Button } from '~/shared/ui/button';

function pluralizeMembers(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${count} участника`;
  return `${count} участников`;
}

export const GroupsListWidget: FC = () => {
  const { data: groups, isLoading, error } = useGroups();
  const [createOpen, setCreateOpen] = useState(false);

  const handleOpenCreate = () => setCreateOpen(true);

  return (
    <main className="mx-auto max-w-[960px] px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#111111] sm:text-3xl">Мои группы</h1>

        <Button type="button" onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" />
          Создать группу
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-40 animate-pulse rounded-2xl border border-[#E4E4E7] bg-white p-6"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#111111] bg-white p-6 text-sm text-[#111111]">
          Не удалось загрузить список групп: {error.message}
        </div>
      ) : !groups || groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E4E7] bg-white px-6 py-14 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F4F4F5] text-[#111111]">
            <Users className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold text-[#111111]">Пока нет ни одной группы</h2>

          <p className="mt-1.5 max-w-sm text-sm text-[#71717A]">
            Создайте группу для поездки, ужина или общих покупок и пригласите друзей по ссылке.
          </p>

          <Button type="button" onClick={handleOpenCreate} className="mt-5">
            <Plus className="h-4 w-4" />
            Создать первую группу
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {groups.map((group) => (
            <Link
              key={group.id}
              href={`/groups/${group.id}`}
              className="group flex flex-col justify-between rounded-2xl border border-[#E4E4E7] bg-white p-6 transition-colors hover:border-[#111111]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold text-[#111111]">{group.name}</h2>

                  <p className="mt-1 truncate text-sm text-[#71717A]">
                    {pluralizeMembers(group.memberCount)}

                    {group.description ? ` · ${group.description}` : ''}
                  </p>
                </div>

                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#A1A1AA] transition-transform group-hover:translate-x-0.5 group-hover:text-[#111111]" />
              </div>

              <div className="mt-6 flex items-end justify-between border-t border-[#F4F4F5] pt-4">
                <div>
                  <p className="text-xs text-[#71717A]">Всего расходов</p>

                  <p className="mt-0.5 text-lg font-bold tabular-nums text-[#111111]">
                    {formatRub(group.totalExpensesKopecks)}
                  </p>
                </div>

                <BalancePill balanceKopecks={group.myBalanceKopecks} zeroLabel="В расчёте · 0 ₽" />
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#E4E4E7] bg-[#F4F4F5]/70 px-4 py-3 text-xs text-[#71717A]">
        <Link2 className="h-4 w-4 shrink-0 text-[#52525B]" />

        <span>
          Есть ссылка-приглашение от друзей? Просто откройте её в браузере, чтобы присоединиться к
          группе.
        </span>
      </div>

      <CreateGroupDialog open={createOpen} onOpenChange={setCreateOpen} />
    </main>
  );
};
