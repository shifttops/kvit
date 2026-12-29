import { type INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { GlobalExceptionFilter } from './common/http-exception.filter';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const FORBIDDEN_MUTATING_CONTENT_TYPES = new Set([
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
]);

export function configureApp(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.set('trust proxy', 1);

  app.use(helmet());
  app.use(cookieParser());

  const appOrigin = process.env.APP_ORIGIN ?? 'http://localhost:3040';
  const allowedOrigins = new Set(appOrigin.split(',').map((o) => o.trim()));

  // Guard state-changing cookie requests against cross-site and HTML form CSRF.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!MUTATING_METHODS.has(req.method)) {
      next();
      return;
    }

    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path,
      });
      return;
    }

    const rawSecFetchSite = req.headers['sec-fetch-site'];
    const secFetchSite = Array.isArray(rawSecFetchSite) ? rawSecFetchSite[0] : rawSecFetchSite;
    if (secFetchSite?.trim().toLowerCase() === 'cross-site') {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path,
      });
      return;
    }

    const rawContentType = req.headers['content-type'];
    const contentTypeHeader = Array.isArray(rawContentType) ? rawContentType[0] : rawContentType;
    const mediaType = contentTypeHeader?.split(';')[0]?.trim().toLowerCase();
    if (mediaType && FORBIDDEN_MUTATING_CONTENT_TYPES.has(mediaType)) {
      res.status(415).json({
        statusCode: 415,
        message: 'Неподдерживаемый тип содержимого',
        path,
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
