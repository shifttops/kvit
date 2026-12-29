import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { ENTITIES, MIGRATIONS } from './database/data-source';
import { GroupsModule } from './groups/groups.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isProd = config.get<string>('NODE_ENV') === 'production';
        const url = config.get<string>('DATABASE_URL');
        if (isProd && !url) {
          throw new Error('DATABASE_URL must be explicitly set in production');
        }
        return {
          type: 'postgres',
          url: url ?? 'postgresql://kvit:kvit_local_dev@127.0.0.1:5440/kvit',
          entities: ENTITIES,
          migrations: MIGRATIONS,
          synchronize: false,
        };
      },
    }),
    HealthModule,
    AuthModule,
    GroupsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
