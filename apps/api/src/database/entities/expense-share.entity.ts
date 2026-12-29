import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { ExpenseEntity } from './expense.entity';
import { UserEntity } from './user.entity';

@Entity('expense_shares')
@Unique(['expenseId', 'userId'])
export class ExpenseShareEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'expense_id', type: 'uuid' })
  expenseId: string;

  @ManyToOne(() => ExpenseEntity, (e) => e.shares, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'expense_id' })
  expense: ExpenseEntity;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @Column({ name: 'amount_kopecks', type: 'integer' })
  amountKopecks: number;
}
