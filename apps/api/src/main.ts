import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? '3140');
  await app.listen(port, '0.0.0.0');
  logger.log(`Kvit API listening on http://0.0.0.0:${port}/api/v1`);
}

bootstrap().catch((err: unknown) => {
  logger.error('Failed to bootstrap API', err instanceof Error ? err.stack : String(err));
  process.exitCode = 1;
});
