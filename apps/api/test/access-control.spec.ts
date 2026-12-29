import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

describe('Kvit API — Access Control & Minsk E2E', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    process.env.COOKIE_SECURE = 'false';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    dataSource = moduleRef.get(DataSource);
    await dataSource.runMigrations();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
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

    // Invite preview leaks only group name & memberCount, zero expense/member details.
    const detailRes = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    const inviteToken: string = detailRes.body.group.inviteToken;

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

    // Joining via invite unlocks read access, but regular member cannot rotate invite or edit group.
    await outsider.agent.post(`/api/v1/invites/${inviteToken}/join`).expect(200);
    await outsider.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    await outsider.agent.post(`/api/v1/groups/${groupId}/invite/rotate`).expect(403);
    await outsider.agent
      .patch(`/api/v1/groups/${groupId}`)
      .send({ name: 'Взломанная группа' })
      .expect(403);

    // Group owner can edit group name and description.
    const patchRes = await sasha.agent
      .patch(`/api/v1/groups/${groupId}`)
      .send({ name: 'Приватная поездка (обновлено)', description: 'Новое описание' })
      .expect(200);
    expect(patchRes.body.group.name).toBe('Приватная поездка (обновлено)');
  });

  it('executes the Minsk scenario over HTTP and enforces expense deletion rules', async () => {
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
        title: 'Ужин',
        category: 'food',
        amountKopecks: 600_000,
        paidByUserId: sasha.user.id,
        splitMode: 'equal',
        participantIds: [sasha.user.id, dima.user.id],
      })
      .expect(201);

    // Non-owner Petya cannot delete Sasha's expense
    await petya.agent.delete(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`).expect(403);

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
  });
});
