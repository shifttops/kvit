import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ExpenseShareEntity } from '../database/entities/expense-share.entity';
import { ExpenseEntity } from '../database/entities/expense.entity';
import { GroupMemberEntity } from '../database/entities/group-member.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { SettlementEntity } from '../database/entities/settlement.entity';
import { ExpensesService } from './expenses.service';
import { GroupEventsService } from './group-events.service';
import { GroupMemberGuard } from './group-member.guard';
import { GroupsController } from './groups.controller';
import { GroupsService } from './groups.service';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { SettlementsService } from './settlements.service';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      GroupEntity,
      GroupMemberEntity,
      ExpenseEntity,
      ExpenseShareEntity,
      SettlementEntity,
    ]),
  ],
  controllers: [GroupsController, InvitesController],
  providers: [
    GroupEventsService,
    GroupsService,
    ExpensesService,
    SettlementsService,
    InvitesService,
    GroupMemberGuard,
  ],
})
export class GroupsModule {}
