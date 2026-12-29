import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { RedisService } from '../redis/redis.service';

const HEALTH_PROBE_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} health probe timed out after ${ms}ms`)),
      ms
    );
    timer.unref();
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService
  ) {}

  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const [dbResult, redisResult] = await Promise.allSettled([
      withTimeout(this.dataSource.query('SELECT 1'), HEALTH_PROBE_TIMEOUT_MS, 'PostgreSQL'),
      withTimeout(this.redisService.ping(), HEALTH_PROBE_TIMEOUT_MS, 'Redis'),
    ]);

    const db = dbResult.status === 'fulfilled' ? 'ok' : 'error';
    const redis =
      redisResult.status === 'fulfilled' && redisResult.value === 'PONG' ? 'ok' : 'error';

    if (db !== 'ok' || redis !== 'ok') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'degraded', db, redis };
    }

    return { status: 'ok', db, redis };
  }
}
