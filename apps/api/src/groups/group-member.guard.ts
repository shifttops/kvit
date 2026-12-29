import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/current-user.decorator';
import { GroupMemberEntity } from '../database/entities/group-member.entity';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type GroupScopedRequest = AuthenticatedRequest & {
  groupMembership?: GroupMemberEntity;
};

@Injectable()
export class GroupMemberGuard implements CanActivate {
  constructor(
    @InjectRepository(GroupMemberEntity)
    private readonly memberRepo: Repository<GroupMemberEntity>
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<GroupScopedRequest>();
    const rawGroupId = req.params?.groupId;
    const groupId = typeof rawGroupId === 'string' ? rawGroupId : undefined;

    if (!groupId || !UUID_RE.test(groupId)) {
      throw new BadRequestException('Некорректный идентификатор группы');
    }
    if (!req.user) {
      throw new ForbiddenException('Нет доступа к группе');
    }

    const membership = await this.memberRepo.findOne({
      where: { groupId, userId: req.user.id },
    });
    if (!membership) {
      throw new ForbiddenException('Вы не состоите в этой группе');
    }

    req.groupMembership = membership;
    return true;
  }
}
