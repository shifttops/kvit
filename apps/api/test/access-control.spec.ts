import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AppDataSource } from '../src/database/data-source';
import { RedisService } from '../src/redis/redis.service';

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

const ORIGIN = 'http://localhost:3040';

async function deleteRedisKeysByPattern(redisService: RedisService, pattern: string) {
  const client = redisService.getClient();
  let cursor = '0';
  do {
    const [nextCursor, keys] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    if (keys.length > 0) {
      await client.del(...keys);
    }
    cursor = nextCursor;
  } while (cursor !== '0');
}

describe('Kvit API — Access Control, CSRF, Auth Lifecycle & Minsk E2E', () => {
  let app: INestApplication;
  let migrationUrl: string;
  const createdUserIds: string[] = [];
  const createdGroupIds: string[] = [];

  const originalEnv = {
    COOKIE_SECURE: process.env.COOKIE_SECURE,
    MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    ENFORCE_RLS_ROLE: process.env.ENFORCE_RLS_ROLE,
    APP_ORIGIN: process.env.APP_ORIGIN,
  };

  const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    migrationUrl =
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
    process.env.APP_ORIGIN = ORIGIN;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');

    await deleteRedisKeysByPattern(app.get(RedisService), 'kvit:rl:*');
  });

  afterAll(async () => {
    try {
      if (app) {
        const redisService = app.get(RedisService);
        await deleteRedisKeysByPattern(redisService, 'kvit:sess:*');
        await deleteRedisKeysByPattern(redisService, 'kvit:rl:*');
        await app.close();
      }
    } finally {
      if (createdGroupIds.length > 0 || createdUserIds.length > 0) {
        AppDataSource.setOptions({ url: migrationUrl });
        if (!AppDataSource.isInitialized) {
          await AppDataSource.initialize();
        }
        if (createdGroupIds.length > 0) {
          await AppDataSource.query(`DELETE FROM "groups" WHERE "id" = ANY($1::uuid[])`, [
            createdGroupIds,
          ]);
        }
        if (createdUserIds.length > 0) {
          await AppDataSource.query(`DELETE FROM "groups" WHERE "owner_id" = ANY($1::uuid[])`, [
            createdUserIds,
          ]);
          await AppDataSource.query(`DELETE FROM "users" WHERE "id" = ANY($1::uuid[])`, [
            createdUserIds,
          ]);
        }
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
    }
  });

  const registerAgent = async (name: string) => {
    const agent = request.agent(app.getHttpServer());
    const email = `${name.toLowerCase()}.${unique()}@test.kvit`;
    const password = 'Password123!';
    const res = await agent
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({ name, email, password })
      .expect(201);
    const user = res.body.user as { id: string; name: string; email: string };
    createdUserIds.push(user.id);
    const setCookies = res.headers['set-cookie'];
    const rawCookieHeader = Array.isArray(setCookies) ? setCookies[0] : setCookies;
    const sessionCookie = typeof rawCookieHeader === 'string' ? rawCookieHeader.split(';')[0] : '';
    return { agent, user, email, password, sessionCookie };
  };

  it('exposes db + redis health without throttling, safely handles j: cookies, and enforces CSRF + Content-Type guards', async () => {
    const redisService = app.get(RedisService);
    await deleteRedisKeysByPattern(redisService, 'kvit:rl:*');

    const healthRes = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(healthRes.body).toEqual({ status: 'ok', db: 'ok', redis: 'ok' });
    expect(healthRes.headers['x-ratelimit-limit']).toBeUndefined();

    // Calling /health must bypass RedisThrottlerStorage completely.
    const [, rlKeysAfterHealth] = await redisService
      .getClient()
      .scan('0', 'MATCH', 'kvit:rl:*', 'COUNT', 100);
    expect(rlKeysAfterHealth).toEqual([]);

    // Malformed cookie-parser j: JSON cookies must never crash with 500.
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', 'kvit_sid=j:{"length":16}')
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', 'kvit_sid=j:{}')
      .expect(204);

    const user = await registerAgent('SecurityTester');

    // Invalid Origin -> 403
    await user.agent
      .post('/api/v1/groups')
      .set('Origin', 'https://evil.example')
      .send({ name: 'Evil Origin' })
      .expect(403);

    // Cross-site and same-site Sec-Fetch-Site -> 403
    await user.agent
      .post('/api/v1/groups')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ name: 'Cross-site попытка' })
      .expect(403);

    await user.agent
      .post('/api/v1/groups')
      .set('Sec-Fetch-Site', 'same-site')
      .send({ name: 'Same-site поддомен' })
      .expect(403);

    // Cookie-authenticated mutating request with neither valid Origin nor Sec-Fetch-Site: same-origin -> 403
    await user.agent
      .post('/api/v1/groups')
      .send({ name: 'Без Origin и Sec-Fetch-Site' })
      .expect(403);

    // Non-JSON Content-Type -> 415
    await user.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('name=FormUrlEncodedAttempt')
      .expect(415);

    await user.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'text/plain')
      .send('{"name":"PlainTextAttempt"}')
      .expect(415);

    await user.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'multipart/form-data; boundary=----kvit')
      .send('------kvit--\r\n')
      .expect(415);

    // Valid Sec-Fetch-Site: same-origin without Origin header is allowed.
    const sameOriginGroup = await user.agent
      .post('/api/v1/groups')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ name: 'Разрешённый same-origin' })
      .expect(201);
    createdGroupIds.push(sameOriginGroup.body.group.id as string);
  });

  it('enforces auth lifecycle: duplicate register 409, login, and logout invalidating Redis session', async () => {
    const registered = await registerAgent('AuthLifecycle');

    // Duplicate registration (including different casing) -> 409
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({
        name: 'Duplicate',
        email: registered.email.toUpperCase(),
        password: 'AnotherPassword123!',
      })
      .expect(409);

    // Wrong password -> 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: registered.email, password: 'WrongPassword123!' })
      .expect(401);

    // Valid login sets fresh kvit_sid cookie
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: registered.email, password: registered.password })
      .expect(200);
    expect(loginRes.body.user).toEqual(registered.user);

    const setCookies = loginRes.headers['set-cookie'];
    const rawCookieHeader = Array.isArray(setCookies) ? setCookies[0] : setCookies;
    expect(typeof rawCookieHeader).toBe('string');
    const sessionCookiePair = (rawCookieHeader as string).split(';')[0];

    // Session cookie works on /auth/me before logout
    const meBefore = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookiePair)
      .expect(200);
    expect(meBefore.body.user).toEqual(registered.user);

    // Logout revokes the session key in Redis
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', sessionCookiePair)
      .expect(204);

    // Replaying the captured session cookie after logout must return 401 (deleted in Redis)
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookiePair)
      .expect(401);
  });

  it('blocks unauthenticated access, enforces strict group membership isolation, invite privacy, and null patch semantics', async () => {
    await request(app.getHttpServer()).get('/api/v1/groups').expect(401);

    const sasha = await registerAgent('Sasha');
    const outsider = await registerAgent('Outsider');

    const groupRes = await sasha.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .send({ name: 'Приватная поездка' })
      .expect(201);
    const groupId: string = groupRes.body.group.id;
    createdGroupIds.push(groupId);

    // Non-member cannot read group, add expense, settle, or rotate invite.
    await outsider.agent.get(`/api/v1/groups/${groupId}`).expect(403);
    await outsider.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Origin', ORIGIN)
      .send({
        title: 'Чужой расход',
        category: 'food',
        amountKopecks: 100_000,
        paidByUserId: outsider.user.id,
        splitMode: 'equal',
        participantIds: [outsider.user.id],
      })
      .expect(403);
    await outsider.agent
      .post(`/api/v1/groups/${groupId}/invite/rotate`)
      .set('Origin', ORIGIN)
      .expect(403);

    // Group owner cannot inject a non-member as payer or split participant.
    await sasha.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Origin', ORIGIN)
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

    // Unauthenticated guest preview leaks NO groupId, expenses, or members.
    const previewRes = await request(app.getHttpServer())
      .get(`/api/v1/invites/${inviteToken}`)
      .expect(200);
    expect(previewRes.body).toEqual({
      name: 'Приватная поездка',
      description: null,
      memberCount: 1,
      alreadyMember: false,
    });
    expect(Object.keys(previewRes.body).sort()).toEqual([
      'alreadyMember',
      'description',
      'memberCount',
      'name',
    ]);
    expect(previewRes.body.groupId).toBeUndefined();
    expect(previewRes.body.operations).toBeUndefined();
    expect(previewRes.body.members).toBeUndefined();

    // Authenticated outsider preview also gets alreadyMember=false and NO groupId.
    const outsiderPreviewRes = await outsider.agent
      .get(`/api/v1/invites/${inviteToken}`)
      .expect(200);
    expect(outsiderPreviewRes.body).toEqual({
      name: 'Приватная поездка',
      description: null,
      memberCount: 1,
      alreadyMember: false,
    });
    expect(outsiderPreviewRes.body.groupId).toBeUndefined();

    // Authenticated member preview gets alreadyMember=true and groupId for direct navigation.
    const memberPreviewRes = await sasha.agent.get(`/api/v1/invites/${inviteToken}`).expect(200);
    expect(memberPreviewRes.body).toEqual({
      name: 'Приватная поездка',
      description: null,
      memberCount: 1,
      alreadyMember: true,
      groupId,
    });

    // Joining via invite unlocks read access, is idempotent, and regular member cannot rotate invite or edit group.
    const firstJoin = await outsider.agent
      .post(`/api/v1/invites/${inviteToken}/join`)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(firstJoin.body).toEqual({ groupId, joined: true });

    const secondJoin = await outsider.agent
      .post(`/api/v1/invites/${inviteToken}/join`)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(secondJoin.body).toEqual({ groupId, joined: false });

    await outsider.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    await outsider.agent
      .post(`/api/v1/groups/${groupId}/invite/rotate`)
      .set('Origin', ORIGIN)
      .expect(403);
    await outsider.agent
      .patch(`/api/v1/groups/${groupId}`)
      .set('Origin', ORIGIN)
      .send({ name: 'Взломанная группа' })
      .expect(403);

    // Group PATCH validation: { name: null } -> 400 (NOT 500), { description: null } -> 200 clears description.
    await sasha.agent
      .patch(`/api/v1/groups/${groupId}`)
      .set('Origin', ORIGIN)
      .send({ name: null })
      .expect(400);

    const patchRes = await sasha.agent
      .patch(`/api/v1/groups/${groupId}`)
      .set('Origin', ORIGIN)
      .send({ name: 'Приватная поездка (обновлено)', description: 'Новое описание' })
      .expect(200);
    expect(patchRes.body.group).toEqual({
      id: groupId,
      name: 'Приватная поездка (обновлено)',
      description: 'Новое описание',
    });

    const clearDescRes = await sasha.agent
      .patch(`/api/v1/groups/${groupId}`)
      .set('Origin', ORIGIN)
      .send({ description: null })
      .expect(200);
    expect(clearDescRes.body.group.description).toBeNull();

    const afterClearDetail = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(afterClearDetail.body.group.description).toBeNull();

    // Rotate invite invalidates previous token and preview still omits groupId.
    const rotateRes = await sasha.agent
      .post(`/api/v1/groups/${groupId}/invite/rotate`)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(rotateRes.body.inviteToken).toBeTruthy();
    expect(rotateRes.body.inviteToken).not.toBe(inviteToken);
    await request(app.getHttpServer()).get(`/api/v1/invites/${inviteToken}`).expect(404);
    const rotatedPreview = await request(app.getHttpServer())
      .get(`/api/v1/invites/${rotateRes.body.inviteToken as string}`)
      .expect(200);
    expect(rotatedPreview.body).toEqual({
      name: 'Приватная поездка (обновлено)',
      description: null,
      memberCount: 2,
      alreadyMember: false,
    });
    expect(rotatedPreview.body.groupId).toBeUndefined();
  });

  it('executes the Minsk scenario, SQL-aggregated group list, settlement validation/delete, and expense delete', async () => {
    const sasha = await registerAgent('Sasha');
    const petya = await registerAgent('Petya');
    const dima = await registerAgent('Dima');
    const stranger = await registerAgent('Stranger');

    const groupRes = await sasha.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .send({ name: 'Поездка в Минск E2E' })
      .expect(201);
    const groupId: string = groupRes.body.group.id;
    createdGroupIds.push(groupId);

    const initDetail = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    const inviteToken: string = initDetail.body.group.inviteToken;

    await petya.agent.post(`/api/v1/invites/${inviteToken}/join`).set('Origin', ORIGIN).expect(200);
    await dima.agent.post(`/api/v1/invites/${inviteToken}/join`).set('Origin', ORIGIN).expect(200);

    // 1) Dinner: Sasha pays 6 000 RUB, split equally between Sasha & Dima
    const dinnerRes = await sasha.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Origin', ORIGIN)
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
    await petya.agent
      .delete(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`)
      .set('Origin', ORIGIN)
      .expect(403);
    await petya.agent
      .patch(`/api/v1/groups/${groupId}/expenses/${dinnerRes.body.id}`)
      .set('Origin', ORIGIN)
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
      .set('Origin', ORIGIN)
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
      .set('Origin', ORIGIN)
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
    const taxiRes = await dima.agent
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Origin', ORIGIN)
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

    // Settlement validation: from === to -> 400, non-member -> 400
    await dima.agent
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Origin', ORIGIN)
      .send({
        fromUserId: dima.user.id,
        toUserId: dima.user.id,
        amountKopecks: 50_000,
      })
      .expect(400);

    await dima.agent
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Origin', ORIGIN)
      .send({
        fromUserId: dima.user.id,
        toUserId: stranger.user.id,
        amountKopecks: 50_000,
      })
      .expect(400);

    // Dima records settlement of 2 000 RUB to Petya
    const settlementRes = await dima.agent
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Origin', ORIGIN)
      .send({
        fromUserId: dima.user.id,
        toUserId: petya.user.id,
        amountKopecks: 200_000,
        note: 'Перевод по СБП',
      })
      .expect(201);
    const settlementId = settlementRes.body.id as string;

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

    // Settlement delete: other regular member (Petya) -> 403; recorder (Dima) -> 204
    await petya.agent
      .delete(`/api/v1/groups/${groupId}/settlements/${settlementId}`)
      .set('Origin', ORIGIN)
      .expect(403);

    await dima.agent
      .delete(`/api/v1/groups/${groupId}/settlements/${settlementId}`)
      .set('Origin', ORIGIN)
      .expect(204);

    // Owner (Sasha) can also delete a settlement recorded by another member (Dima) -> 204
    const secondSettlementRes = await dima.agent
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Origin', ORIGIN)
      .send({
        fromUserId: dima.user.id,
        toUserId: petya.user.id,
        amountKopecks: 200_000,
      })
      .expect(201);

    await sasha.agent
      .delete(`/api/v1/groups/${groupId}/settlements/${secondSettlementRes.body.id as string}`)
      .set('Origin', ORIGIN)
      .expect(204);

    // Expense delete: author (Dima) deletes Taxi -> 204 and total drops by 150 000 kopecks
    await dima.agent
      .delete(`/api/v1/groups/${groupId}/expenses/${taxiRes.body.id as string}`)
      .set('Origin', ORIGIN)
      .expect(204);

    const afterExpenseDelete = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(afterExpenseDelete.body.summary.totalExpensesKopecks).toBe(1_200_000);
    expect(afterExpenseDelete.body.summary.expensesCount).toBe(2);
  });

  it('enforces SSE auth/membership guards and streams real-time group events over HTTP', async () => {
    await request(app.getHttpServer()).get('/api/v1/groups/events').expect(401);

    const sasha = await registerAgent('SseSasha');
    const petya = await registerAgent('SsePetya');
    const outsider = await registerAgent('SseOutsider');

    const groupRes = await sasha.agent
      .post('/api/v1/groups')
      .set('Origin', ORIGIN)
      .send({ name: 'SSE Live Group' })
      .expect(201);
    const groupId: string = groupRes.body.group.id;
    createdGroupIds.push(groupId);

    // Outsider cannot open group-scoped SSE stream (403 before stream opens).
    await outsider.agent.get(`/api/v1/groups/${groupId}/events`).expect(403);

    const detailRes = await sasha.agent.get(`/api/v1/groups/${groupId}`).expect(200);
    const inviteToken: string = detailRes.body.group.inviteToken;
    await petya.agent.post(`/api/v1/invites/${inviteToken}/join`).set('Origin', ORIGIN).expect(200);

    const address = app.getHttpServer().address() as AddressInfo;

    interface SseFrame {
      event: string;
      data: string;
    }

    const openSseClient = (path: string, cookie: string) =>
      new Promise<{
        statusCode: number;
        headers: http.IncomingHttpHeaders;
        nextEvent: (timeoutMs?: number) => Promise<SseFrame>;
        close: () => Promise<void>;
      }>((resolve, reject) => {
        const req = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path,
            headers: {
              Accept: 'text/event-stream',
              Cookie: cookie,
            },
          },
          (res) => {
            const queue: SseFrame[] = [];
            const waiters: Array<(frame: SseFrame) => void> = [];
            let buffer = '';

            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              buffer += chunk;
              let boundary = buffer.indexOf('\n\n');
              while (boundary !== -1) {
                const rawBlock = buffer.slice(0, boundary);
                buffer = buffer.slice(boundary + 2);
                boundary = buffer.indexOf('\n\n');

                let event = 'message';
                const dataLines: string[] = [];
                for (const line of rawBlock.split('\n')) {
                  if (line.startsWith('event:')) {
                    event = line.slice('event:'.length).trim();
                  } else if (line.startsWith('data:')) {
                    dataLines.push(line.slice('data:'.length).trim());
                  }
                }
                if (dataLines.length > 0) {
                  const frame: SseFrame = { event, data: dataLines.join('\n') };
                  const waiter = waiters.shift();
                  if (waiter) {
                    waiter(frame);
                  } else {
                    queue.push(frame);
                  }
                }
              }
            });

            const nextEvent = (timeoutMs = 5_000) => {
              const buffered = queue.shift();
              if (buffered) {
                return Promise.resolve(buffered);
              }
              return new Promise<SseFrame>((resolveFrame, rejectFrame) => {
                const onFrame = (frame: SseFrame) => {
                  clearTimeout(timer);
                  resolveFrame(frame);
                };
                const timer = setTimeout(() => {
                  const idx = waiters.indexOf(onFrame);
                  if (idx !== -1) waiters.splice(idx, 1);
                  rejectFrame(new Error(`Timed out waiting for SSE event on ${path}`));
                }, timeoutMs);
                timer.unref();
                waiters.push(onFrame);
              });
            };

            const close = () =>
              new Promise<void>((resolveClose) => {
                if (res.destroyed) {
                  resolveClose();
                  return;
                }
                res.once('close', () => resolveClose());
                res.destroy();
                req.destroy();
              });

            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers,
              nextEvent,
              close,
            });
          }
        );

        req.on('error', (err) => {
          reject(err);
        });
      });

    const groupStream = await openSseClient(
      `/api/v1/groups/${groupId}/events`,
      sasha.sessionCookie
    );
    const userStream = await openSseClient('/api/v1/groups/events', sasha.sessionCookie);

    try {
      expect(groupStream.statusCode).toBe(200);
      expect(groupStream.headers['content-type']).toContain('text/event-stream');
      expect(groupStream.headers['cache-control']).toBe('no-store, no-transform');
      expect(groupStream.headers['x-accel-buffering']).toBe('no');

      expect(userStream.statusCode).toBe(200);
      expect(userStream.headers['content-type']).toContain('text/event-stream');

      const groupConnected = await groupStream.nextEvent();
      expect(groupConnected.event).toBe('connected');
      expect(JSON.parse(groupConnected.data)).toEqual({ scope: 'group', groupId });

      const userConnected = await userStream.nextEvent();
      expect(userConnected.event).toBe('connected');
      expect(JSON.parse(userConnected.data)).toEqual({ scope: 'user' });

      // Another member creates an expense -> both SSE streams receive real-time invalidation signals.
      await petya.agent
        .post(`/api/v1/groups/${groupId}/expenses`)
        .set('Origin', ORIGIN)
        .send({
          title: 'Кофе по дороге',
          category: 'food',
          amountKopecks: 80_000,
          paidByUserId: petya.user.id,
          splitMode: 'equal',
          participantIds: [sasha.user.id, petya.user.id],
        })
        .expect(201);

      const groupUpdate = await groupStream.nextEvent();
      expect(groupUpdate.event).toBe('group_updated');
      const groupPayload = JSON.parse(groupUpdate.data) as Record<string, unknown>;
      expect(Object.keys(groupPayload).sort()).toEqual(['groupId', 'ts', 'type']);
      expect(groupPayload).toMatchObject({
        type: 'expense.created',
        groupId,
      });

      const userUpdate = await userStream.nextEvent();
      expect(userUpdate.event).toBe('groups_updated');
      const userPayload = JSON.parse(userUpdate.data) as Record<string, unknown>;
      expect(Object.keys(userPayload).sort()).toEqual(['groupId', 'ts', 'type']);
      expect(userPayload).toMatchObject({
        type: 'expense.created',
        groupId,
      });
    } finally {
      await Promise.all([groupStream.close(), userStream.close()]);
    }
  });
});
