import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { RlsContextService } from '../database/rls-context.service';
import { GroupEventsService } from './group-events.service';

export interface InvitePreviewDto {
  name: string;
  description: string | null;
  memberCount: number;
}

interface InvitePreviewRow {
  name: string;
  description: string | null;
  member_count: number | string;
}

interface InviteJoinRow {
  group_id: string;
  joined: boolean;
}

@Injectable()
export class InvitesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rlsContext: RlsContextService,
    private readonly groupEvents: GroupEventsService
  ) {}

  async previewInvite(token: string): Promise<InvitePreviewDto> {
    if (!token || token.length < 8 || token.length > 64) {
      throw new NotFoundException('Приглашение не найдено');
    }

    const rows = (await this.dataSource.query(
      'SELECT name, description, member_count FROM public.kvit_preview_invite($1)',
      [token]
    )) as InvitePreviewRow[];
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Приглашение не найдено или устарело');
    }

    return {
      name: row.name,
      description: row.description,
      memberCount: Number(row.member_count),
    };
  }

  async joinByInvite(token: string, userId: string): Promise<{ groupId: string; joined: boolean }> {
    if (!token || token.length < 8 || token.length > 64) {
      throw new NotFoundException('Приглашение не найдено или устарело');
    }

    const result = await this.rlsContext.runAsUser(userId, async (manager) => {
      const rows = (await manager.query(
        'SELECT group_id, joined FROM public.kvit_join_by_invite($1)',
        [token]
      )) as InviteJoinRow[];
      const row = rows[0];
      if (!row) {
        throw new NotFoundException('Приглашение не найдено или устарело');
      }

      return {
        groupId: row.group_id,
        joined: Boolean(row.joined),
      };
    });

    if (result.joined) {
      const memberUserIds = await this.rlsContext.runAsUser(userId, async (manager) => {
        const members = await manager.find(GroupMemberEntity, {
          where: { groupId: result.groupId },
          select: { userId: true },
        });
        return members.map((m) => m.userId);
      });
      await this.groupEvents.publishGroupEvent('member.joined', result.groupId, memberUserIds);
    }

    return result;
  }
}
