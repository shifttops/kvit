import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MemberRole } from '../common/categories';
import { ExpenseShareEntity } from '../database/entities/expense-share.entity';
import { ExpenseEntity } from '../database/entities/expense.entity';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { RlsContextService } from '../database/rls-context.service';
import { splitEqual, validateManualSplit } from '../ledger/balance-calculator';
import type { CreateExpenseDto } from './dto/create-expense.dto';
import { GroupEventsService } from './group-events.service';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly rlsContext: RlsContextService,
    private readonly groupEvents: GroupEventsService
  ) {}

  async addExpense(groupId: string, currentUserId: string, dto: CreateExpenseDto) {
    const { id, memberUserIds } = await this.rlsContext.runAsUser(
      currentUserId,
      async (manager) => {
        const members = await manager.find(GroupMemberEntity, { where: { groupId } });
        const memberUserIds = members.map((m) => m.userId);
        const memberIds = new Set(memberUserIds);

        if (!memberIds.has(dto.paidByUserId)) {
          throw new BadRequestException('Плательщик не является участником этой группы');
        }

        const computedShares = this.computeSharesOrThrow(memberIds, dto);
        const expenseDate = dto.expenseDate ?? new Date().toISOString().slice(0, 10);

        const expense = await manager.save(
          manager.create(ExpenseEntity, {
            groupId,
            title: dto.title.trim(),
            category: dto.category,
            amountKopecks: dto.amountKopecks,
            paidByUserId: dto.paidByUserId,
            splitMode: dto.splitMode,
            createdByUserId: currentUserId,
            expenseDate,
          })
        );

        await manager.save(
          computedShares.map((s) =>
            manager.create(ExpenseShareEntity, {
              expenseId: expense.id,
              userId: s.userId,
              amountKopecks: s.amountKopecks,
            })
          )
        );

        return { id: expense.id, memberUserIds };
      }
    );

    await this.groupEvents.publishGroupEvent('expense.created', groupId, memberUserIds);
    return { id };
  }

  async updateExpense(
    groupId: string,
    expenseId: string,
    currentUserId: string,
    myRole: MemberRole,
    dto: CreateExpenseDto
  ) {
    const { id, memberUserIds } = await this.rlsContext.runAsUser(
      currentUserId,
      async (manager) => {
        // Check visibility and author/owner permission before acquiring FOR UPDATE:
        // PostgreSQL evaluates the UPDATE RLS policy on SELECT ... FOR UPDATE,
        // which would otherwise hide another member's expense as 404 instead of 403.
        const visible = await manager.findOne(ExpenseEntity, {
          where: { id: expenseId, groupId },
        });
        if (!visible) {
          throw new NotFoundException('Расход не найден');
        }
        if (myRole !== 'owner' && visible.createdByUserId !== currentUserId) {
          throw new ForbiddenException(
            'Редактировать расход может только автор или создатель группы'
          );
        }

        const existing = await manager
          .createQueryBuilder(ExpenseEntity, 'expense')
          .setLock('pessimistic_write')
          .where('expense.id = :expenseId AND expense.groupId = :groupId', { expenseId, groupId })
          .getOne();

        if (!existing) {
          throw new NotFoundException('Расход не найден');
        }

        const members = await manager.find(GroupMemberEntity, { where: { groupId } });
        const memberUserIds = members.map((m) => m.userId);
        const memberIds = new Set(memberUserIds);
        if (!memberIds.has(dto.paidByUserId)) {
          throw new BadRequestException('Плательщик не является участником этой группы');
        }

        const computedShares = this.computeSharesOrThrow(memberIds, dto);
        const expenseDate = dto.expenseDate ?? existing.expenseDate;

        existing.title = dto.title.trim();
        existing.category = dto.category;
        existing.amountKopecks = dto.amountKopecks;
        existing.paidByUserId = dto.paidByUserId;
        existing.splitMode = dto.splitMode;
        existing.expenseDate = expenseDate;
        await manager.save(existing);

        await manager.delete(ExpenseShareEntity, { expenseId: existing.id });
        await manager.save(
          computedShares.map((s) =>
            manager.create(ExpenseShareEntity, {
              expenseId: existing.id,
              userId: s.userId,
              amountKopecks: s.amountKopecks,
            })
          )
        );

        return { id: existing.id, memberUserIds };
      }
    );

    await this.groupEvents.publishGroupEvent('expense.updated', groupId, memberUserIds);
    return { id };
  }

  async deleteExpense(
    groupId: string,
    expenseId: string,
    currentUserId: string,
    myRole: MemberRole
  ) {
    const memberUserIds = await this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const expense = await manager.findOne(ExpenseEntity, { where: { id: expenseId, groupId } });
      if (!expense) {
        throw new NotFoundException('Расход не найден');
      }
      if (myRole !== 'owner' && expense.createdByUserId !== currentUserId) {
        throw new ForbiddenException('Удалить расход может только автор или создатель группы');
      }
      await manager.delete(ExpenseEntity, { id: expense.id, groupId });
      const members = await manager.find(GroupMemberEntity, {
        where: { groupId },
        select: { userId: true },
      });
      return members.map((m) => m.userId);
    });

    await this.groupEvents.publishGroupEvent('expense.deleted', groupId, memberUserIds);
  }

  private computeSharesOrThrow(memberIds: Set<string>, dto: CreateExpenseDto) {
    if (dto.splitMode === 'equal') {
      if (!dto.participantIds || dto.participantIds.length === 0) {
        throw new BadRequestException('Выберите хотя бы одного участника для равного деления');
      }
      for (const participantId of dto.participantIds) {
        if (!memberIds.has(participantId)) {
          throw new BadRequestException('Все участники деления должны состоять в этой группе');
        }
      }
      try {
        return splitEqual(dto.amountKopecks, dto.participantIds);
      } catch (err) {
        throw new BadRequestException(err instanceof Error ? err.message : 'Ошибка расчёта долей');
      }
    }

    if (!dto.shares || dto.shares.length === 0) {
      throw new BadRequestException('Укажите доли участников для ручного деления');
    }
    for (const share of dto.shares) {
      if (!memberIds.has(share.userId)) {
        throw new BadRequestException('Все участники деления должны состоять в этой группе');
      }
    }
    try {
      return validateManualSplit(dto.amountKopecks, dto.shares);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Сумма долей не совпадает с суммой расхода'
      );
    }
  }
}
