import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import type { RedisService } from '../redis/redis.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let dataSource: { query: jest.Mock };
  let redisService: { ping: jest.Mock };
  let controller: HealthController;
  let res: { status: jest.Mock };

  beforeEach(() => {
    dataSource = { query: jest.fn() };
    redisService = { ping: jest.fn() };
    controller = new HealthController(
      dataSource as unknown as DataSource,
      redisService as unknown as RedisService
    );
    res = { status: jest.fn() };
  });

  it('has @SkipThrottle() metadata applied to the controller', () => {
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', HealthController)).toBe(true);
  });

  it('returns 200 ok when both PostgreSQL and Redis succeed', async () => {
    dataSource.query.mockResolvedValueOnce([{ '?column?': 1 }]);
    redisService.ping.mockResolvedValueOnce('PONG');

    const body = await controller.check(res as unknown as Response);

    expect(body).toEqual({ status: 'ok', db: 'ok', redis: 'ok' });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('returns 503 degraded when Redis fails', async () => {
    dataSource.query.mockResolvedValueOnce([{ '?column?': 1 }]);
    redisService.ping.mockRejectedValueOnce(new Error('Redis connection refused'));

    const body = await controller.check(res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toEqual({ status: 'degraded', db: 'ok', redis: 'error' });
  });

  it('returns 503 degraded when Redis returns non-PONG payload', async () => {
    dataSource.query.mockResolvedValueOnce([{ '?column?': 1 }]);
    redisService.ping.mockResolvedValueOnce('LOADING');

    const body = await controller.check(res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toEqual({ status: 'degraded', db: 'ok', redis: 'error' });
  });

  it('returns 503 degraded when PostgreSQL fails', async () => {
    dataSource.query.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    redisService.ping.mockResolvedValueOnce('PONG');

    const body = await controller.check(res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toEqual({ status: 'degraded', db: 'error', redis: 'ok' });
  });
});
