import type { RedisService } from './redis.service';
import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  let evalMock: jest.Mock;
  let storage: RedisThrottlerStorage;

  beforeEach(() => {
    evalMock = jest.fn();
    const redisService = {
      getClient: () => ({ eval: evalMock }),
    } as unknown as RedisService;
    storage = new RedisThrottlerStorage(redisService);
  });

  it('invokes atomic Lua script with kvit:rl key and converts pttl milliseconds to seconds', async () => {
    evalMock.mockResolvedValueOnce([3, 45_200, 0, 0]);

    const record = await storage.increment('127.0.0.1:login', 60_000, 20, 30_000, 'default');

    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, numKeys, storageKey, ttlArg, limitArg, blockDurationArg] = evalMock.mock
      .calls[0] as [string, number, string, string, string, string];
    expect(script).toContain("redis.call('INCR', key)");
    expect(script).toContain("redis.call('PEXPIRE', key, ttl)");
    expect(numKeys).toBe(1);
    expect(storageKey).toBe('kvit:rl:default:127.0.0.1:login');
    expect(ttlArg).toBe('60000');
    expect(limitArg).toBe('20');
    expect(blockDurationArg).toBe('30000');

    expect(record).toEqual({
      totalHits: 3,
      timeToExpire: 46,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('reports isBlocked=true and timeToBlockExpire in seconds when limit is exceeded', async () => {
    evalMock.mockResolvedValueOnce([21, 29_100, 1, 29_100]);

    const record = await storage.increment('client-key', 60_000, 20, 30_000, 'auth');

    expect(evalMock).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'kvit:rl:auth:client-key',
      '60000',
      '20',
      '30000'
    );
    expect(record).toEqual({
      totalHits: 21,
      timeToExpire: 30,
      isBlocked: true,
      timeToBlockExpire: 30,
    });
  });

  it('clamps non-positive ttl/blockDuration inputs and handles non-array fallback safely', async () => {
    evalMock.mockResolvedValueOnce(null);

    const record = await storage.increment('k', 0, 5, -100, 'default');

    expect(evalMock).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'kvit:rl:default:k',
      '1',
      '5',
      '0'
    );
    expect(record).toEqual({
      totalHits: 1,
      timeToExpire: 1,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });
});
