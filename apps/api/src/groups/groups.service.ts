import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CATEGORY_LABELS, type MemberRole } from '../common/categories';
import { generateOpaqueToken } from '../common/crypto.util';
import { ExpenseEntity } from '../database/entities/expense.entity';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { SettlementEntity } from '../database/entities/settlement.entity';
import { RlsContextService } from '../database/rls-context.service';
import { calculateGroupSummary } from '../ledger/balance-calculator';
import type { CreateGroupDto } from './dto/create-group.dto';
import type { UpdateGroupDto } from './dto/update-group.dto';

interface GroupListAggregateRow {
  id: string;
  name: string;
  description: string | null;
  role: MemberRole;
  member_count: string | number;
  total_expenses_kopecks: string | number;
  my_balance_kopecks: string | number;
  created_at: Date | string;
}

function compareDesc(a: string, b: string): number {
  return a > b ? -1 : a < b ? 1 : 0;
}

@Injectable()
export class GroupsService {
  constructor(private readonly rlsContext: RlsContextService) {}

  async listGroupsForUser(userId: string) {
    return this.rlsContext.runAsUser(userId, async (manager) => {
      const rows = (await manager.query(
        `
        WITH my_memberships AS (
          SELECT
            gm.group_id,
            gm.role,
            gm.joined_at,
            g.name,
            g.description,
            g.created_at
          FROM group_members gm
          INNER JOIN groups g ON g.id = gm.group_id
          WHERE gm.user_id = $1
        ),
        member_counts AS (
          SELECT
            gm.group_id,
            COUNT(DISTINCT gm.user_id) AS member_count
          FROM group_members gm
          WHERE gm.group_id IN (SELECT group_id FROM my_memberships)
          GROUP BY gm.group_id
        ),
        expense_stats AS (
          SELECT
            e.group_id,
            COALESCE(SUM(e.amount_kopecks), 0) AS total_expenses_kopecks,
            COALESCE(SUM(CASE WHEN e.paid_by_user_id = $1 THEN e.amount_kopecks ELSE 0 END), 0) AS paid_kopecks
          FROM expenses e
          WHERE e.group_id IN (SELECT group_id FROM my_memberships)
          GROUP BY e.group_id
        ),
        share_stats AS (
          SELECT
            e.group_id,
            COALESCE(SUM(es.amount_kopecks), 0) AS share_kopecks
          FROM expense_shares es
          INNER JOIN expenses e ON e.id = es.expense_id
          WHERE e.group_id IN (SELECT group_id FROM my_memberships)
            AND es.user_id = $1
          GROUP BY e.group_id
        ),
        settlement_stats AS (
          SELECT
            s.group_id,
            COALESCE(SUM(CASE WHEN s.from_user_id = $1 THEN s.amount_kopecks ELSE 0 END), 0) AS settled_out_kopecks,
            COALESCE(SUM(CASE WHEN s.to_user_id = $1 THEN s.amount_kopecks ELSE 0 END), 0) AS settled_in_kopecks
          FROM settlements s
          WHERE s.group_id IN (SELECT group_id FROM my_memberships)
            AND (s.from_user_id = $1 OR s.to_user_id = $1)
          GROUP BY s.group_id
        )
        SELECT
          m.group_id AS id,
          m.name,
          m.description,
          m.role,
          COALESCE(mc.member_count, 0) AS member_count,
          COALESCE(es.total_expenses_kopecks, 0) AS total_expenses_kopecks,
          (
            COALESCE(es.paid_kopecks, 0)
            - COALESCE(ss.share_kopecks, 0)
            + COALESCE(st.settled_out_kopecks, 0)
            - COALESCE(st.settled_in_kopecks, 0)
          ) AS my_balance_kopecks,
          m.created_at
        FROM my_memberships m
        LEFT JOIN member_counts mc ON mc.group_id = m.group_id
        LEFT JOIN expense_stats es ON es.group_id = m.group_id
        LEFT JOIN share_stats ss ON ss.group_id = m.group_id
        LEFT JOIN settlement_stats st ON st.group_id = m.group_id
        ORDER BY m.joined_at DESC, m.group_id ASC
        `,
        [userId]
      )) as GroupListAggregateRow[];

      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        role: row.role,
        memberCount: Number(row.member_count),
        totalExpensesKopecks: Number(row.total_expenses_kopecks),
        myBalanceKopecks: Number(row.my_balance_kopecks),
        createdAt: (row.created_at instanceof Date
          ? row.created_at
          : new Date(row.created_at)
        ).toISOString(),
      }));
    });
  }

  async createGroup(userId: string, dto: CreateGroupDto) {
    return this.rlsContext.runAsUser(userId, async (manager) => {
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
    return this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const group = await manager.findOne(GroupEntity, { where: { id: groupId } });
      if (!group) {
        throw new NotFoundException('Группа не найдена');
      }

      const members = await manager.find(GroupMemberEntity, {
        where: { groupId },
        relations: { user: true },
        order: { joinedAt: 'ASC' },
      });
      const expenses = await manager.find(ExpenseEntity, {
        where: { groupId },
        relations: { shares: true, paidByUser: true },
        order: { createdAt: 'DESC', id: 'DESC' },
      });
      const settlements = await manager.find(SettlementEntity, {
        where: { groupId },
        relations: { fromUser: true, toUser: true, recordedByUser: true },
        order: { createdAt: 'DESC', id: 'DESC' },
      });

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
      ].sort((a, b) => compareDesc(a.createdAt, b.createdAt) || compareDesc(a.id, b.id));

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
    });
  }

  async updateGroup(
    groupId: string,
    currentUserId: string,
    myRole: MemberRole,
    dto: UpdateGroupDto
  ) {
    if (myRole !== 'owner') {
      throw new ForbiddenException('Изменять настройки группы может только её создатель');
    }

    return this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const group = await manager.findOne(GroupEntity, { where: { id: groupId } });
      if (!group) {
        throw new NotFoundException('Группа не найдена');
      }

      if (dto.name !== undefined) {
        group.name = dto.name.trim();
      }
      if (dto.description !== undefined) {
        group.description = dto.description.trim() || null;
      }

      const saved = await manager.save(group);
      return {
        id: saved.id,
        name: saved.name,
        description: saved.description,
      };
    });
  }

  async rotateInviteToken(groupId: string, currentUserId: string, myRole: MemberRole) {
    if (myRole !== 'owner') {
      throw new ForbiddenException('Обновлять ссылку-приглашение может только создатель группы');
    }

    return this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const nextToken = generateOpaqueToken(24);
      const result = await manager.update(GroupEntity, { id: groupId }, { inviteToken: nextToken });
      if (!result.affected) {
        throw new NotFoundException('Группа не найдена');
      }
      return { inviteToken: nextToken };
    });
  }
}
