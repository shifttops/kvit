import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MemberRole } from '../common/categories';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { SettlementEntity } from '../database/entities/settlement.entity';
import { RlsContextService } from '../database/rls-context.service';
import type { CreateSettlementDto } from './dto/create-settlement.dto';

@Injectable()
export class SettlementsService {
  constructor(private readonly rlsContext: RlsContextService) {}

  async addSettlement(groupId: string, currentUserId: string, dto: CreateSettlementDto) {
    if (dto.fromUserId === dto.toUserId) {
      throw new BadRequestException('Отправитель и получатель перевода должны отличаться');
    }

    return this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const members = await manager.find(GroupMemberEntity, { where: { groupId } });
      const memberIds = new Set(members.map((m) => m.userId));

      if (!memberIds.has(dto.fromUserId) || !memberIds.has(dto.toUserId)) {
        throw new BadRequestException('Оба участника перевода должны состоять в этой группе');
      }

      const saved = await manager.save(
        manager.create(SettlementEntity, {
          groupId,
          fromUserId: dto.fromUserId,
          toUserId: dto.toUserId,
          amountKopecks: dto.amountKopecks,
          note: dto.note?.trim() || null,
          recordedByUserId: currentUserId,
        })
      );

      return { id: saved.id };
    });
  }

  async deleteSettlement(
    groupId: string,
    settlementId: string,
    currentUserId: string,
    myRole: MemberRole
  ) {
    return this.rlsContext.runAsUser(currentUserId, async (manager) => {
      const settlement = await manager.findOne(SettlementEntity, {
        where: { id: settlementId, groupId },
      });
      if (!settlement) {
        throw new NotFoundException('Запись о переводе не найдена');
      }
      if (myRole !== 'owner' && settlement.recordedByUserId !== currentUserId) {
        throw new ForbiddenException(
          'Удалить перевод может только автор записи или создатель группы'
        );
      }
      await manager.delete(SettlementEntity, { id: settlement.id, groupId });
    });
  }
}
