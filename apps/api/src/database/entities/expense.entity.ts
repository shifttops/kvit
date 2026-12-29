import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ExpenseCategory, SplitMode } from '../../common/categories';
import { ExpenseShareEntity } from './expense-share.entity';
import { GroupEntity } from './group.entity';
import { UserEntity } from './user.entity';

@Entity('expenses')
export class ExpenseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'group_id', type: 'uuid' })
  groupId: string;

  @ManyToOne(() => GroupEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group: GroupEntity;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 32 })
  category: ExpenseCategory;

  @Column({ name: 'amount_kopecks', type: 'integer' })
  amountKopecks: number;

  @Column({ name: 'paid_by_user_id', type: 'uuid' })
  paidByUserId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'paid_by_user_id' })
  paidByUser: UserEntity;

  @Column({ name: 'split_mode', type: 'varchar', length: 16 })
  splitMode: SplitMode;

  @Column({ name: 'created_by_user_id', type: 'uuid' })
  createdByUserId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by_user_id' })
  createdByUser: UserEntity;

  @Column({ name: 'expense_date', type: 'date' })
  expenseDate: string;

  @OneToMany(() => ExpenseShareEntity, (s) => s.expense, { cascade: true })
  shares: ExpenseShareEntity[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
