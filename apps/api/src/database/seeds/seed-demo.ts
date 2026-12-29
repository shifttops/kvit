import 'dotenv/config';
import { generateOpaqueToken, hashPassword } from '../../common/crypto.util';
import { splitEqual, validateManualSplit } from '../../ledger/balance-calculator';
import { AppDataSource } from '../data-source';
import { ExpenseShareEntity } from '../entities/expense-share.entity';
import { ExpenseEntity } from '../entities/expense.entity';
import { GroupMemberEntity } from '../entities/group-member.entity';
import { GroupEntity } from '../entities/group.entity';
import { UserEntity } from '../entities/user.entity';

const DEMO_INVITE_TOKEN = process.env.DEMO_INVITE_TOKEN ?? 'minsk-trip-demo-2026';

async function seedDemo(): Promise<void> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  try {
    await AppDataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(UserEntity);
      const groupRepo = manager.getRepository(GroupEntity);
      const memberRepo = manager.getRepository(GroupMemberEntity);
      const expenseRepo = manager.getRepository(ExpenseEntity);
      const shareRepo = manager.getRepository(ExpenseShareEntity);

      const ensureUser = async (email: string, name: string): Promise<UserEntity> => {
        const existing = await userRepo.findOne({ where: { email } });
        if (existing) return existing;
        const rawPassword = process.env.DEMO_USER_PASSWORD || generateOpaqueToken(24);
        const passwordHash = await hashPassword(rawPassword);
        return userRepo.save(userRepo.create({ email, name, passwordHash }));
      };

      const sasha = await ensureUser('sasha@demo.kvit', 'Саша');
      const petya = await ensureUser('petya@demo.kvit', 'Петя');
      const dima = await ensureUser('dima@demo.kvit', 'Дима');

      const existingGroup = await groupRepo.findOne({ where: { inviteToken: DEMO_INVITE_TOKEN } });
      if (existingGroup) {
        console.log(
          `Demo group "${existingGroup.name}" already exists (${existingGroup.id}), skipping seed.`
        );
        return;
      }

      const group = await groupRepo.save(
        groupRepo.create({
          name: 'Поездка в Минск',
          description: 'Выходные с друзьями — ужин, билеты и такси по городу',
          ownerId: sasha.id,
          inviteToken: DEMO_INVITE_TOKEN,
        })
      );

      await memberRepo.save([
        memberRepo.create({ groupId: group.id, userId: sasha.id, role: 'owner' }),
        memberRepo.create({ groupId: group.id, userId: petya.id, role: 'member' }),
        memberRepo.create({ groupId: group.id, userId: dima.id, role: 'member' }),
      ]);

      const seedExpense = async (params: {
        title: string;
        category: 'food' | 'tickets' | 'transport';
        amountKopecks: number;
        paidByUserId: string;
        splitMode: 'equal' | 'manual';
        shares: Array<{ userId: string; amountKopecks: number }>;
        expenseDate: string;
      }) => {
        const expense = await expenseRepo.save(
          expenseRepo.create({
            groupId: group.id,
            title: params.title,
            category: params.category,
            amountKopecks: params.amountKopecks,
            paidByUserId: params.paidByUserId,
            splitMode: params.splitMode,
            createdByUserId: params.paidByUserId,
            expenseDate: params.expenseDate,
          })
        );
        await shareRepo.save(
          params.shares.map((s) =>
            shareRepo.create({
              expenseId: expense.id,
              userId: s.userId,
              amountKopecks: s.amountKopecks,
            })
          )
        );
      };

      await seedExpense({
        title: 'Ужин',
        category: 'food',
        amountKopecks: 600_000,
        paidByUserId: sasha.id,
        splitMode: 'equal',
        shares: splitEqual(600_000, [sasha.id, dima.id]),
        expenseDate: '2026-12-27',
      });

      await seedExpense({
        title: 'Билеты',
        category: 'tickets',
        amountKopecks: 600_000,
        paidByUserId: petya.id,
        splitMode: 'equal',
        shares: splitEqual(600_000, [petya.id, sasha.id]),
        expenseDate: '2026-12-27',
      });

      await seedExpense({
        title: 'Такси',
        category: 'transport',
        amountKopecks: 150_000,
        paidByUserId: dima.id,
        splitMode: 'manual',
        shares: validateManualSplit(150_000, [
          { userId: dima.id, amountKopecks: 50_000 },
          { userId: petya.id, amountKopecks: 100_000 },
        ]),
        expenseDate: '2026-12-28',
      });

      console.log(`Seeded demo group "${group.name}" (${group.id})`);
    });
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
