import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { CATEGORY_LABELS, type MemberRole } from '../common/categories';
import { generateOpaqueToken } from '../common/crypto.util';
import { ExpenseShareEntity } from '../database/entities/expense-share.entity';
import { ExpenseEntity } from '../database/entities/expense.entity';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { SettlementEntity } from '../database/entities/settlement.entity';
import {
  calculateGroupSummary,
  splitEqual,
  validateManualSplit,
} from '../ledger/balance-calculator';
import type { CreateExpenseDto } from './dto/create-expense.dto';
import type { CreateGroupDto } from './dto/create-group.dto';
import type { CreateSettlementDto } from './dto/create-settlement.dto';
import type { UpdateGroupDto } from './dto/update-group.dto';

@Injectable()
export class GroupsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(GroupEntity)
    private readonly groupRepo: Repository<GroupEntity>,
    @InjectRepository(GroupMemberEntity)
    private readonly memberRepo: Repository<GroupMemberEntity>,
    @InjectRepository(ExpenseEntity)
    private readonly expenseRepo: Repository<ExpenseEntity>,
    @InjectRepository(SettlementEntity)
    private readonly settlementRepo: Repository<SettlementEntity>
  ) {}

  async listGroupsForUser(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { userId },
      relations: { group: true },
      order: { joinedAt: 'DESC' },
    });

    if (memberships.length === 0) {
      return [];
    }

    const groupIds = memberships.map((m) => m.groupId);

    const [allMembers, allExpenses, allSettlements] = await Promise.all([
      this.memberRepo.find({
        where: { groupId: In(groupIds) },
        relations: { user: true },
      }),
      this.expenseRepo.find({
        where: { groupId: In(groupIds) },
        relations: { shares: true },
      }),
      this.settlementRepo.find({
        where: { groupId: In(groupIds) },
      }),
    ]);

    const membersByGroup = new Map<string, GroupMemberEntity[]>();
    for (const m of allMembers) {
      const list = membersByGroup.get(m.groupId) ?? [];
      list.push(m);
      membersByGroup.set(m.groupId, list);
    }
    const expensesByGroup = new Map<string, ExpenseEntity[]>();
    for (const e of allExpenses) {
      const list = expensesByGroup.get(e.groupId) ?? [];
      list.push(e);
      expensesByGroup.set(e.groupId, list);
    }
    const settlementsByGroup = new Map<string, SettlementEntity[]>();
    for (const s of allSettlements) {
      const list = settlementsByGroup.get(s.groupId) ?? [];
      list.push(s);
      settlementsByGroup.set(s.groupId, list);
    }

    return memberships.map((membership) => {
      const gMembers = membersByGroup.get(membership.groupId) ?? [];
      const gExpenses = expensesByGroup.get(membership.groupId) ?? [];
      const gSettlements = settlementsByGroup.get(membership.groupId) ?? [];

      const summary = calculateGroupSummary(
        gMembers.map((m) => ({ userId: m.userId, name: m.user.name })),
        gExpenses.map((e) => ({
          id: e.id,
          category: e.category,
          amountKopecks: e.amountKopecks,
          paidByUserId: e.paidByUserId,
          shares: e.shares.map((s) => ({ userId: s.userId, amountKopecks: s.amountKopecks })),
        })),
        gSettlements.map((s) => ({
          id: s.id,
          fromUserId: s.fromUserId,
          toUserId: s.toUserId,
          amountKopecks: s.amountKopecks,
        }))
      );

      const myBalance = summary.balances.find((b) => b.userId === userId)?.netBalanceKopecks ?? 0;

      return {
        id: membership.group.id,
        name: membership.group.name,
        description: membership.group.description,
        role: membership.role,
        memberCount: gMembers.length,
        totalExpensesKopecks: summary.totalExpensesKopecks,
        myBalanceKopecks: myBalance,
        createdAt: membership.group.createdAt.toISOString(),
      };
    });
  }

  async createGroup(userId: string, dto: CreateGroupDto) {
    return this.dataSource.transaction(async (manager) => {
      const group = await manager.save(
        manager.create(GroupEntity, {
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          ownerId: userId,
          inviteToken: generateOpaqueToken(24),
        })
      );

      await manager.save(
        manager.create(GroupMemberEntity, {
          groupId: group.id,
          userId,
          role: 'owner',
        })
      );

      return {
        id: group.id,
        name: group.name,
        description: group.description,
        role: 'owner' as MemberRole,
        memberCount: 1,
        totalExpensesKopecks: 0,
        myBalanceKopecks: 0,
        createdAt: group.createdAt.toISOString(),
      };
    });
  }

  async getGroupDetail(groupId: string, currentUserId: string, myRole: MemberRole) {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Группа не найдена');
    }

    const [members, expenses, settlements] = await Promise.all([
      this.memberRepo.find({
        where: { groupId },
        relations: { user: true },
        order: { joinedAt: 'ASC' },
      }),
      this.expenseRepo.find({
        where: { groupId },
        relations: { shares: true, paidByUser: true },
        order: { createdAt: 'DESC' },
      }),
      this.settlementRepo.find({
        where: { groupId },
        relations: { fromUser: true, toUser: true, recordedByUser: true },
        order: { createdAt: 'DESC' },
      }),
    ]);

    const memberNameById = new Map(members.map((m) => [m.userId, m.user.name]));

    const summary = calculateGroupSummary(
      members.map((m) => ({ userId: m.userId, name: m.user.name })),
      expenses.map((e) => ({
        id: e.id,
        category: e.category,
        amountKopecks: e.amountKopecks,
        paidByUserId: e.paidByUserId,
        shares: e.shares.map((s) => ({ userId: s.userId, amountKopecks: s.amountKopecks })),
      })),
      settlements.map((s) => ({
        id: s.id,
        fromUserId: s.fromUserId,
        toUserId: s.toUserId,
        amountKopecks: s.amountKopecks,
      }))
    );

    const operations = [
      ...expenses.map((e) => ({
        type: 'expense' as const,
        id: e.id,
        title: e.title,
        category: e.category,
        categoryLabel: CATEGORY_LABELS[e.category],
        amountKopecks: e.amountKopecks,
        paidByUserId: e.paidByUserId,
        paidByUserName: e.paidByUser.name,
        splitMode: e.splitMode,
        expenseDate: e.expenseDate,
        createdByUserId: e.createdByUserId,
        canDelete: myRole === 'owner' || e.createdByUserId === currentUserId,
        shares: e.shares.map((s) => ({
          userId: s.userId,
          userName: memberNameById.get(s.userId) ?? 'Участник',
          amountKopecks: s.amountKopecks,
        })),
        createdAt: e.createdAt.toISOString(),
      })),
      ...settlements.map((s) => ({
        type: 'settlement' as const,
        id: s.id,
        fromUserId: s.fromUserId,
        fromUserName: s.fromUser.name,
        toUserId: s.toUserId,
        toUserName: s.toUser.name,
        amountKopecks: s.amountKopecks,
        note: s.note,
        recordedByUserId: s.recordedByUserId,
        recordedByUserName: s.recordedByUser.name,
        canDelete: myRole === 'owner' || s.recordedByUserId === currentUserId,
        createdAt: s.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      group: {
        id: group.id,
        name: group.name,
        description: group.description,
        ownerId: group.ownerId,
        myRole,
        inviteToken: group.inviteToken,
        createdAt: group.createdAt.toISOString(),
      },
      members: members.map((m) => ({
        userId: m.userId,
        name: m.user.name,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
      })),
      summary: {
        totalExpensesKopecks: summary.totalExpensesKopecks,
        expensesCount: summary.expensesCount,
        settlementsCount: summary.settlementsCount,
      },
      categoryBreakdown: summary.categoryBreakdown,
      balances: summary.balances,
      transfers: summary.transfers,
      operations,
    };
  }

  async updateGroup(groupId: string, myRole: MemberRole, dto: UpdateGroupDto) {
    if (myRole !== 'owner') {
      throw new ForbiddenException('Изменять настройки группы может только её создатель');
    }

    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Группа не найдена');
    }

    if (dto.name !== undefined) {
      group.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      group.description = dto.description.trim() || null;
    }

    const saved = await this.groupRepo.save(group);
    return {
      id: saved.id,
      name: saved.name,
      description: saved.description,
    };
  }

  async updateExpense(
    groupId: string,
    expenseId: string,
    currentUserId: string,
    myRole: MemberRole,
    dto: CreateExpenseDto
  ) {
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .createQueryBuilder(ExpenseEntity, 'expense')
        .setLock('pessimistic_write')
        .where('expense.id = :expenseId AND expense.groupId = :groupId', { expenseId, groupId })
        .getOne();

      if (!existing) {
        throw new NotFoundException('Расход не найден');
      }
      if (myRole !== 'owner' && existing.createdByUserId !== currentUserId) {
        throw new ForbiddenException(
          'Редактировать расход может только автор или создатель группы'
        );
      }

      const members = await manager.find(GroupMemberEntity, { where: { groupId } });
      const memberIds = new Set(members.map((m) => m.userId));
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

      return { id: existing.id };
    });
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

  async rotateInviteToken(groupId: string, myRole: MemberRole) {
    if (myRole !== 'owner') {
      throw new ForbiddenException('Обновлять ссылку-приглашение может только создатель группы');
    }
    const nextToken = generateOpaqueToken(24);
    await this.groupRepo.update({ id: groupId }, { inviteToken: nextToken });
    return { inviteToken: nextToken };
  }

  async previewInvite(token: string) {
    if (!token || token.length < 8 || token.length > 64) {
      throw new NotFoundException('Приглашение не найдено');
    }
    const group = await this.groupRepo.findOne({ where: { inviteToken: token } });
    if (!group) {
      throw new NotFoundException('Приглашение не найдено или устарело');
    }
    const memberCount = await this.memberRepo.count({ where: { groupId: group.id } });
    return {
      groupId: group.id,
      name: group.name,
      description: group.description,
      memberCount,
    };
  }

  async joinByInvite(token: string, userId: string) {
    if (!token || token.length < 8 || token.length > 64) {
      throw new NotFoundException('Приглашение не найдено или устарело');
    }
    const group = await this.groupRepo.findOne({ where: { inviteToken: token } });
    if (!group) {
      throw new NotFoundException('Приглашение не найдено или устарело');
    }

    const result = await this.memberRepo
      .createQueryBuilder()
      .insert()
      .into(GroupMemberEntity)
      .values({ groupId: group.id, userId, role: 'member' })
      .orIgnore()
      .execute();

    return { groupId: group.id, joined: (result.identifiers?.length ?? 0) > 0 };
  }

  async addExpense(groupId: string, currentUserId: string, dto: CreateExpenseDto) {
    const members = await this.memberRepo.find({ where: { groupId } });
    const memberIds = new Set(members.map((m) => m.userId));

    if (!memberIds.has(dto.paidByUserId)) {
      throw new BadRequestException('Плательщик не является участником этой группы');
    }

    const computedShares = this.computeSharesOrThrow(memberIds, dto);
    const expenseDate = dto.expenseDate ?? new Date().toISOString().slice(0, 10);

    return this.dataSource.transaction(async (manager) => {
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

      return { id: expense.id };
    });
  }

  async deleteExpense(
    groupId: string,
    expenseId: string,
    currentUserId: string,
    myRole: MemberRole
  ) {
    const expense = await this.expenseRepo.findOne({ where: { id: expenseId, groupId } });
    if (!expense) {
      throw new NotFoundException('Расход не найден');
    }
    if (myRole !== 'owner' && expense.createdByUserId !== currentUserId) {
      throw new ForbiddenException('Удалить расход может только автор или создатель группы');
    }
    await this.expenseRepo.delete({ id: expense.id, groupId });
  }

  async addSettlement(groupId: string, currentUserId: string, dto: CreateSettlementDto) {
    if (dto.fromUserId === dto.toUserId) {
      throw new BadRequestException('Отправитель и получатель перевода должны отличаться');
    }

    const members = await this.memberRepo.find({ where: { groupId } });
    const memberIds = new Set(members.map((m) => m.userId));

    if (!memberIds.has(dto.fromUserId) || !memberIds.has(dto.toUserId)) {
      throw new BadRequestException('Оба участника перевода должны состоять в этой группе');
    }

    const saved = await this.settlementRepo.save(
      this.settlementRepo.create({
        groupId,
        fromUserId: dto.fromUserId,
        toUserId: dto.toUserId,
        amountKopecks: dto.amountKopecks,
        note: dto.note?.trim() || null,
        recordedByUserId: currentUserId,
      })
    );

    return { id: saved.id };
  }

  async deleteSettlement(
    groupId: string,
    settlementId: string,
    currentUserId: string,
    myRole: MemberRole
  ) {
    const settlement = await this.settlementRepo.findOne({ where: { id: settlementId, groupId } });
    if (!settlement) {
      throw new NotFoundException('Запись о переводе не найдена');
    }
    if (myRole !== 'owner' && settlement.recordedByUserId !== currentUserId) {
      throw new ForbiddenException(
        'Удалить перевод может только автор записи или создатель группы'
      );
    }
    await this.settlementRepo.delete({ id: settlement.id, groupId });
  }
}
