import 'dotenv/config';
import { DataSource } from 'typeorm';
import { ExpenseShareEntity } from './entities/expense-share.entity';
import { ExpenseEntity } from './entities/expense.entity';
import { GroupMemberEntity } from './entities/group-member.entity';
import { GroupEntity } from './entities/group.entity';
import { SettlementEntity } from './entities/settlement.entity';
import { UserEntity } from './entities/user.entity';
import { CreateUsersTable1735460001000 } from './migrations/1735460001000-CreateUsersTable';
import { CreateGroupsTable1735460002000 } from './migrations/1735460002000-CreateGroupsTable';
import { CreateGroupMembersTable1735460003000 } from './migrations/1735460003000-CreateGroupMembersTable';
import { CreateExpensesTable1735460004000 } from './migrations/1735460004000-CreateExpensesTable';
import { CreateExpenseSharesTable1735460005000 } from './migrations/1735460005000-CreateExpenseSharesTable';
import { CreateSettlementsTable1735460006000 } from './migrations/1735460006000-CreateSettlementsTable';
import { EnableGroupRls1735460007000 } from './migrations/1735460007000-EnableGroupRls';
import { HardenRlsAndPrivileges1735460008000 } from './migrations/1735460008000-HardenRlsAndPrivileges';
import { InvitePreviewMembership1735460009000 } from './migrations/1735460009000-InvitePreviewMembership';

export const ENTITIES = [
  UserEntity,
  GroupEntity,
  GroupMemberEntity,
  ExpenseEntity,
  ExpenseShareEntity,
  SettlementEntity,
];

export const MIGRATIONS = [
  CreateUsersTable1735460001000,
  CreateGroupsTable1735460002000,
  CreateGroupMembersTable1735460003000,
  CreateExpensesTable1735460004000,
  CreateExpenseSharesTable1735460005000,
  CreateSettlementsTable1735460006000,
  EnableGroupRls1735460007000,
  HardenRlsAndPrivileges1735460008000,
  InvitePreviewMembership1735460009000,
];

export const AppDataSource = new DataSource({
  type: 'postgres',
  url:
    process.env.MIGRATION_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgresql://kvit:kvit_local_dev@127.0.0.1:5440/kvit',
  entities: ENTITIES,
  migrations: MIGRATIONS,
  synchronize: false,
});
