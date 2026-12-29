import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisService } from '../redis/redis.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService
  ) {}

  @Get()
  async check() {
    const [dbResult, redisResult] = await Promise.allSettled([
      this.dataSource.query('SELECT 1'),
      this.redisService.ping(),
    ]);

    const db = dbResult.status === 'fulfilled' ? 'ok' : 'error';
    const redis =
      redisResult.status === 'fulfilled' && redisResult.value === 'PONG' ? 'ok' : 'error';

    if (db !== 'ok' || redis !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'degraded',
        db,
        redis,
      });
    }

    return { status: 'ok', db, redis };
  }
}
