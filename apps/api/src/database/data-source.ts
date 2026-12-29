import 'dotenv/config';
import { DataSource } from 'typeorm';
import { ExpenseShareEntity } from './entities/expense-share.entity';
import { ExpenseEntity } from './entities/expense.entity';
import { GroupMemberEntity } from './entities/group-member.entity';
import { GroupEntity } from './entities/group.entity';
import { SessionEntity } from './entities/session.entity';
import { SettlementEntity } from './entities/settlement.entity';
import { UserEntity } from './entities/user.entity';
import { InitSchema1735460000000 } from './migrations/1735460000000-InitSchema';

export const ENTITIES = [
  UserEntity,
  SessionEntity,
  GroupEntity,
  GroupMemberEntity,
  ExpenseEntity,
  ExpenseShareEntity,
  SettlementEntity,
];

export const MIGRATIONS = [InitSchema1735460000000];

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgresql://kvit:kvit_local_dev@127.0.0.1:5440/kvit',
  entities: ENTITIES,
  migrations: MIGRATIONS,
  synchronize: false,
});
