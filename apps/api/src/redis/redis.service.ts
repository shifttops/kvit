import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6394';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(private readonly configService: ConfigService) {
    const isProd =
      (this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV) === 'production';
    const configuredUrl = this.configService.get<string>('REDIS_URL')?.trim();
    if (isProd && !configuredUrl) {
      throw new Error('REDIS_URL must be explicitly set in production');
    }
    const url = configuredUrl || DEFAULT_REDIS_URL;
    this.client = new Redis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    this.client.on('error', (err: Error) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });
  }

  getClient(): Redis {
    return this.client;
  }

  createSubscriber(): Redis {
    return this.client.duplicate({
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
  }

  get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  setEx(key: string, ttlSeconds: number, value: string): Promise<'OK'> {
    const seconds = Math.max(1, Math.floor(ttlSeconds));
    return this.client.setex(key, seconds, value);
  }

  del(key: string): Promise<number> {
    return this.client.del(key);
  }

  ping(): Promise<string> {
    return this.client.ping();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => {
      this.client.disconnect();
    });
  }
}
