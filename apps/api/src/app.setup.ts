import { type INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { GlobalExceptionFilter } from './common/http-exception.filter';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function configureApp(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.set('trust proxy', 1);

  app.use(helmet());
  app.use(cookieParser());

  const appOrigin = process.env.APP_ORIGIN ?? 'http://localhost:3040';
  const allowedOrigins = new Set(appOrigin.split(',').map((o) => o.trim()));

  // Guard state-changing cookie requests against cross-subdomain CSRF when Origin is present.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && MUTATING_METHODS.has(req.method) && !allowedOrigins.has(origin)) {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path: (req.originalUrl ?? req.url ?? '').split('?')[0],
      });
      return;
    }
    next();
  });

  app.enableCors({
    origin: Array.from(allowedOrigins),
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
}
