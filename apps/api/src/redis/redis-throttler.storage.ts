import { Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from './redis.service';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

const INCREMENT_LUA_SCRIPT = `
local key = KEYS[1]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])

local totalHits = redis.call('INCR', key)
local pttl = redis.call('PTTL', key)

if totalHits == 1 or pttl < 0 then
  redis.call('PEXPIRE', key, ttl)
  pttl = ttl
end

local isBlocked = 0
local timeToBlockExpireMs = 0

if totalHits > limit then
  isBlocked = 1
  if totalHits == limit + 1 and blockDuration > pttl then
    redis.call('PEXPIRE', key, blockDuration)
    pttl = blockDuration
  end
  timeToBlockExpireMs = pttl
end

return { totalHits, pttl, isBlocked, timeToBlockExpireMs }
`;

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redisService: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<ThrottlerStorageRecord> {
    const storageKey = `kvit:rl:${throttlerName}:${key}`;
    const safeTtl = Math.max(1, Math.floor(ttl));
    const safeBlockDuration = Math.max(0, Math.floor(blockDuration));

    const result = await this.redisService
      .getClient()
      .eval(
        INCREMENT_LUA_SCRIPT,
        1,
        storageKey,
        String(safeTtl),
        String(limit),
        String(safeBlockDuration)
      );

    const [totalHits, pttlMs, blockedFlag, blockPttlMs] = Array.isArray(result)
      ? result.map((value) => Number(value))
      : [1, safeTtl, 0, 0];

    const isBlocked = blockedFlag === 1;

    return {
      totalHits,
      timeToExpire: Math.max(0, Math.ceil(pttlMs / 1000)),
      isBlocked,
      timeToBlockExpire: isBlocked ? Math.max(0, Math.ceil(blockPttlMs / 1000)) : 0,
    };
  }
}
