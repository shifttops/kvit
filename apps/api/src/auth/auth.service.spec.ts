import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { sha256Hex } from '../common/crypto.util';
import type { UserEntity } from '../database/entities/user.entity';
import type { RedisService } from '../redis/redis.service';
import { AuthService, readSessionCookie, SESSION_COOKIE_NAME } from './auth.service';

function createConfigService(values: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn((key: string, defaultValue?: string) => {
      const value = values[key];
      return value !== undefined ? value : defaultValue;
    }),
  } as unknown as ConfigService;
}

describe('AuthService & readSessionCookie', () => {
  describe('readSessionCookie', () => {
    it('returns the cookie string when kvit_sid is a string', () => {
      expect(readSessionCookie({ cookies: { [SESSION_COOKIE_NAME]: 'valid-session-token' } })).toBe(
        'valid-session-token'
      );
    });

    it('returns undefined when cookies are missing, null, or lack kvit_sid', () => {
      expect(readSessionCookie({})).toBeUndefined();
      expect(readSessionCookie({ cookies: undefined })).toBeUndefined();
      expect(readSessionCookie({ cookies: null })).toBeUndefined();
      expect(readSessionCookie({ cookies: { other: 'value' } })).toBeUndefined();
    });

    it('ignores cookie-parser j: JSON objects such as { length: 16 } and other non-strings', () => {
      expect(
        readSessionCookie({ cookies: { [SESSION_COOKIE_NAME]: { length: 16 } } })
      ).toBeUndefined();
      expect(readSessionCookie({ cookies: { [SESSION_COOKIE_NAME]: {} } })).toBeUndefined();
      expect(
        readSessionCookie({ cookies: { [SESSION_COOKIE_NAME]: ['token-in-array'] } })
      ).toBeUndefined();
      expect(readSessionCookie({ cookies: { [SESSION_COOKIE_NAME]: 12345 } })).toBeUndefined();
    });
  });

  describe('AuthService', () => {
    let usersRepo: jest.Mocked<Pick<Repository<UserEntity>, 'findOne' | 'create' | 'save'>>;
    let redisService: jest.Mocked<Pick<RedisService, 'get' | 'setEx' | 'del'>>;

    const makeService = (env: Record<string, string | undefined> = {}) =>
      new AuthService(
        usersRepo as unknown as Repository<UserEntity>,
        redisService as unknown as RedisService,
        createConfigService(env)
      );

    beforeEach(() => {
      usersRepo = {
        findOne: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
      };
      redisService = {
        get: jest.fn(),
        setEx: jest.fn(),
        del: jest.fn(),
      };
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    describe('resolveSession', () => {
      it('returns null without querying Redis for non-string or short tokens', async () => {
        const service = makeService();

        await expect(service.resolveSession(undefined)).resolves.toBeNull();
        await expect(service.resolveSession(null)).resolves.toBeNull();
        await expect(service.resolveSession({ length: 16 })).resolves.toBeNull();
        await expect(service.resolveSession(1234567890123456)).resolves.toBeNull();
        await expect(service.resolveSession('too-short-15chr')).resolves.toBeNull();
        expect(redisService.get).not.toHaveBeenCalled();
      });

      it('returns the parsed AuthUser for a valid Redis session', async () => {
        const service = makeService();
        const token = 'a-valid-opaque-session-token-123456';
        const expectedUser = {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'sasha@test.kvit',
          name: 'Саша',
        };
        redisService.get.mockResolvedValueOnce(JSON.stringify(expectedUser));

        await expect(service.resolveSession(token)).resolves.toEqual(expectedUser);
        expect(redisService.get).toHaveBeenCalledWith(`kvit:sess:${sha256Hex(token)}`);
      });

      it('returns null when Redis has no session entry', async () => {
        const service = makeService();
        redisService.get.mockResolvedValueOnce(null);

        await expect(service.resolveSession('missing-session-token-12345')).resolves.toBeNull();
      });

      it('returns null and logs a warning on corrupt Redis JSON', async () => {
        const service = makeService();
        const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        redisService.get.mockResolvedValueOnce('{not-valid-json');

        await expect(service.resolveSession('corrupt-session-token-12345')).resolves.toBeNull();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Failed to parse session payload from Redis')
        );
      });

      it('returns null and logs a warning when Redis JSON has invalid user shape', async () => {
        const service = makeService();
        const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        redisService.get.mockResolvedValueOnce(JSON.stringify({ id: 42, email: 'a@b.c' }));

        await expect(service.resolveSession('bad-shape-session-token-123')).resolves.toBeNull();
        expect(warnSpy).toHaveBeenCalledWith('Session payload in Redis failed shape validation');
      });
    });

    describe('revokeSession', () => {
      it('is a no-op for non-string or empty tokens', async () => {
        const service = makeService();

        await service.revokeSession(undefined);
        await service.revokeSession(null);
        await service.revokeSession({ length: 16 });
        await service.revokeSession('');

        expect(redisService.del).not.toHaveBeenCalled();
      });

      it('deletes the SHA-256 hashed session key in Redis for a string token', async () => {
        const service = makeService();
        const token = 'session-to-revoke-token-12345';

        await service.revokeSession(token);

        expect(redisService.del).toHaveBeenCalledTimes(1);
        expect(redisService.del).toHaveBeenCalledWith(`kvit:sess:${sha256Hex(token)}`);
      });
    });

    describe('isDemoLoginEnabled', () => {
      it('defaults to false in production unless ENABLE_DEMO_LOGIN is explicitly true', () => {
        expect(makeService({ NODE_ENV: 'production' }).isDemoLoginEnabled()).toBe(false);
        expect(
          makeService({ NODE_ENV: 'production', ENABLE_DEMO_LOGIN: '' }).isDemoLoginEnabled()
        ).toBe(false);
        expect(
          makeService({ NODE_ENV: 'production', ENABLE_DEMO_LOGIN: 'false' }).isDemoLoginEnabled()
        ).toBe(false);
        expect(
          makeService({ NODE_ENV: 'production', ENABLE_DEMO_LOGIN: 'true' }).isDemoLoginEnabled()
        ).toBe(true);
      });

      it('defaults to true outside production unless explicitly disabled', () => {
        expect(makeService({ NODE_ENV: 'development' }).isDemoLoginEnabled()).toBe(true);
        expect(
          makeService({ NODE_ENV: 'development', ENABLE_DEMO_LOGIN: 'false' }).isDemoLoginEnabled()
        ).toBe(false);
      });
    });
  });
});
