import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AppDataSource } from '../src/database/data-source';

interface GroupListItem {
  id: string;
  name: string;
  description: string | null;
  role: 'owner' | 'member';
  memberCount: number;
  totalExpensesKopecks: number;
  myBalanceKopecks: number;
  createdAt: string;
}

describe('Kvit API — Access Control, RLS Role & Minsk E2E', () => {
  let app: INestApplication;

  const originalEnv = {
    COOKIE_SECURE: process.env.COOKIE_SECURE,
    MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    ENFORCE_RLS_ROLE: process.env.ENFORCE_RLS_ROLE,
  };

  const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    const migrationUrl =
      process.env.MIGRATION_DATABASE_URL ?? 'postgresql://kvit:kvit_local_dev@127.0.0.1:5440/kvit';
    const appPassword = process.env.DB_APP_PASSWORD ?? 'kvit_app_local_dev';
    const runtimeUrl = process.env.DATABASE_URL?.includes('kvit_app')
      ? process.env.DATABASE_URL
      : `postgresql://kvit_app:${encodeURIComponent(appPassword)}@127.0.0.1:5440/kvit`;

    AppDataSource.setOptions({ url: migrationUrl });
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    await AppDataSource.runMigrations();
    await AppDataSource.destroy();

    process.env.COOKIE_SECURE = 'false';
    process.env.MIGRATION_DATABASE_URL = migrationUrl;
    process.env.DATABASE_URL = runtimeUrl;
    process.env.ENFORCE_RLS_ROLE = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  const registerAgent = async (name: string) => {
    const agent = request.agent(app.getHttpServer());
    const email = `${name.toLowerCase()}.${unique()}@test.kvit`;
    const res = await agent
      .post('/api/v1/auth/register')
      .send({ name, email, password: 'Password123!' })
      .expect(201);
    return { agent, user: res.body.user as { id: string; name: string; email: string } };
  };

  it('exposes db + redis health and enforces CSRF Sec-Fetch-Site and JSON Content-Type guards', async () => {
    const healthRes = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(healthRes.body).toEqual({ status: 'ok', db: 'ok', redis: 'ok' });

    const user = await registerAgent('SecurityTester');

    await user.agent
      .post('/api/v1/groups')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ name: 'Cross-site попытка' })
      .expect(403);

    await user.agent
      .post('/api/v1/groups')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('name=FormUrlEncodedAttempt')
      .expect(415);
  });

  it('blocks unauthenticated access and enforces strict group membership isolation (anti-IDOR)', async () => {
    await request(app.getHttpServer()).get('/api/v1/groups').expect(401);

    const sasha = await registerAgent('Sasha');
    const outsider = await registerAgent('Outsider');

    const groupRes = await sasha.agent
      .post('/api/v1/groups')
      .send({ name: 'Приватная поездка' })
      .expect(201);
    const groupId: string = groupRes.body.group.id;

    // Non-member cannot read group, add expense, settle, or rotate invite.
    await outsider.agent.get(`/api/v1/groups/${groupId}`).expect(403);
    await outsider.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .send({
        title: 'Чужой расход',
        category: 'food',
        amountKopecks: 100_000,
        paidByUserId: outsider.user.id,
        splitMode: 'equal',
        participantIds: [outsider.user.id],
      })
      .expect(403);
    await outsider.agent.post(`/api/v1/groups/${groupId}/invite/rotate`).expect(403);

    // Group owner cannot inject a non-member as payer or split participant.
    await sasha.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .send({
        title: 'Попытка подмены участника',
        category: 'food',
        amountKopecks: 100_000,
        paidByUserId: sasha.user.id,
        splitMode: 'equal',
        participantIds: [sasha.user.id, outsider.user.id],
      })
      .expect(400);

    // Group detail must not expose member emails.
    const detailRes = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(detailRes.body.members).toHaveLength(1);
    expect(detailRes.body.members[0].email).toBeUndefined();
    const inviteToken: string = detailRes.body.group.inviteToken;

    // Invite preview leaks only group name, description & memberCount, zero expense/member details.
    const previewRes = await request(app.getHttpServer())
      .get(`/api/v1/invites/${inviteToken}`)
      .expect(200);
    expect(previewRes.body).toEqual({
      groupId,
      name: 'Приватная поездка',
      description: null,
      memberCount: 1,
    });
    expect(previewRes.body.operations).toBeUndefined();
    expect(previewRes.body.members).toBeUndefined();

    // Joining via invite unlocks read access, is idempotent, and regular member cannot rotate invite or edit group.
    const firstJoin = await outsider.agent.post(`/api/v1/invites/${inviteToken}/join`).expect(200);
    expect(firstJoin.body).toEqual({ groupId, joined: true });

    const secondJoin = await outsider.agent.post(`/api/v1/invites/${inviteToken}/join`).expect(200);
    expect(secondJoin.body).toEqual({ groupId, joined: false });

    await outsider.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    await outsider.agent.post(`/api/v1/groups/${groupId}/invite/rotate`).expect(403);
    await outsider.agent
      .patch(`/api/v1/groups/${groupId}`)
      .send({ name: 'Взломанная группа' })
      .expect(403);

    // Group owner can edit group name and description, and rotate invite token.
    const patchRes = await sasha.agent
      .patch(`/api/v1/groups/${groupId}`)
      .send({ name: 'Приватная поездка (обновлено)', description: 'Новое описание' })
      .expect(200);
    expect(patchRes.body.group.name).toBe('Приватная поездка (обновлено)');

    const rotateRes = await sasha.agent.post(`/api/v1/groups/${groupId}/invite/rotate`).expect(200);
    expect(rotateRes.body.inviteToken).toBeTruthy();
    expect(rotateRes.body.inviteToken).not.toBe(inviteToken);
    await request(app.getHttpServer()).get(`/api/v1/invites/${inviteToken}`).expect(404);
    const rotatedPreview = await request(app.getHttpServer())
      .get(`/api/v1/invites/${rotateRes.body.inviteToken as string}`)
      .expect(200);
    expect(rotatedPreview.body.memberCount).toBe(2);
  });

  it('executes the Minsk scenario over HTTP with SQL-aggregated group list and expense rules', async () => {
    const sasha = await registerAgent('Sasha');
    const petya = await registerAgent('Petya');
    const dima = await registerAgent('Dima');

    const groupRes = await sasha.agent
      .post('/api/v1/groups')
      .send({ name: 'Поездка в Минск E2E' })
      .expect(201);
    const groupId: string = groupRes.body.group.id;
    const initDetail = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    const inviteToken: string = initDetail.body.group.inviteToken;

    await petya.agent.post(`/api/v1/invites/${inviteToken}/join`).expect(200);
    await dima.agent.post(`/api/v1/invites/${inviteToken}/join`).expect(200);

    // 1) Dinner: Sasha pays 6 000 RUB, split equally between Sasha & Dima
    const dinnerRes = await sasha.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .send({
        title: 'Ужин (черновик)',
        category: 'food',
        amountKopecks: 500_000,
        paidByUserId: sasha.user.id,
        splitMode: 'equal',
        participantIds: [sasha.user.id, dima.user.id],
      })
      .expect(201);

    // Non-owner Petya cannot edit or delete Sasha's expense
    await petya.agent.delete(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`).expect(403);
    await petya.agent
      .patch(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`)
      .send({
        title: 'Ужин',
        category: 'food',
        amountKopecks: 600_000,
        paidByUserId: sasha.user.id,
        splitMode: 'equal',
        participantIds: [sasha.user.id, dima.user.id],
      })
      .expect(403);

    // Author Sasha updates Dinner to 6 000 RUB under FOR UPDATE + RLS
    await sasha.agent
      .patch(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`)
      .send({
        title: 'Ужин',
        category: 'food',
        amountKopecks: 600_000,
        paidByUserId: sasha.user.id,
        splitMode: 'equal',
        participantIds: [sasha.user.id, dima.user.id],
      })
      .expect(200);

    // 2) Tickets: Petya pays 6 000 RUB, split equally between Petya & Sasha
    await petya.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .send({
        title: 'Билеты',
        category: 'tickets',
        amountKopecks: 600_000,
        paidByUserId: petya.user.id,
        splitMode: 'equal',
        participantIds: [petya.user.id, sasha.user.id],
      })
      .expect(201);

    // 3) Taxi: Dima pays 1 500 RUB, manual split Dima 500 + Petya 1 000
    await dima.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .send({
        title: 'Такси',
        category: 'transport',
        amountKopecks: 150_000,
        paidByUserId: dima.user.id,
        splitMode: 'manual',
        shares: [
          { userId: dima.user.id, amountKopecks: 50_000 },
          { userId: petya.user.id, amountKopecks: 100_000 },
        ],
      })
      .expect(201);

    const beforeRes = await dima.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(beforeRes.body.summary.totalExpensesKopecks).toBe(1_350_000);
    expect(beforeRes.body.transfers).toHaveLength(1);
    expect(beforeRes.body.transfers[0]).toMatchObject({
      fromUserId: dima.user.id,
      toUserId: petya.user.id,
      amountKopecks: 200_000,
    });

    // Verify SQL-aggregated group list totals and per-user balances before settlement
    const [sashaList, petyaList, dimaList] = await Promise.all([
      sasha.agent.get('/api/v1/groups').expect(200),
      petya.agent.get('/api/v1/groups').expect(200),
      dima.agent.get('/api/v1/groups').expect(200),
    ]);
    const findGroup = (groups: GroupListItem[]) => groups.find((g) => g.id === groupId);
    expect(findGroup(sashaList.body.groups)).toMatchObject({
      id: groupId,
      role: 'owner',
      memberCount: 3,
      totalExpensesKopecks: 1_350_000,
      myBalanceKopecks: 0,
    });
    expect(findGroup(petyaList.body.groups)).toMatchObject({
      id: groupId,
      role: 'member',
      memberCount: 3,
      totalExpensesKopecks: 1_350_000,
      myBalanceKopecks: 200_000,
    });
    expect(findGroup(dimaList.body.groups)).toMatchObject({
      id: groupId,
      role: 'member',
      memberCount: 3,
      totalExpensesKopecks: 1_350_000,
      myBalanceKopecks: -200_000,
    });

    // Dima records settlement of 2 000 RUB to Petya
    await dima.agent
      .post(`/api/v1/groups/${groupId}/settlements`)
      .send({
        fromUserId: dima.user.id,
        toUserId: petya.user.id,
        amountKopecks: 200_000,
        note: 'Перевод по СБП',
      })
      .expect(201);

    const afterRes = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(afterRes.body.summary.totalExpensesKopecks).toBe(1_350_000);
    expect(afterRes.body.transfers).toEqual([]);
    for (const bal of afterRes.body.balances) {
      expect(bal.netBalanceKopecks).toBe(0);
    }
    expect(afterRes.body.operations).toHaveLength(4);

    // Verify SQL-aggregated balances reset to 0 after settlement
    const [petyaAfterList, dimaAfterList] = await Promise.all([
      petya.agent.get('/api/v1/groups').expect(200),
      dima.agent.get('/api/v1/groups').expect(200),
    ]);
    expect(findGroup(petyaAfterList.body.groups)?.myBalanceKopecks).toBe(0);
    expect(findGroup(dimaAfterList.body.groups)?.myBalanceKopecks).toBe(0);
  });
});
