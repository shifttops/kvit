import { type INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { SESSION_COOKIE_NAME } from './auth/auth.service';
import { GlobalExceptionFilter } from './common/http-exception.filter';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function configureApp(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.set('trust proxy', 1);

  app.use(helmet());
  app.use(cookieParser());

  const appOrigin = process.env.APP_ORIGIN ?? 'http://localhost:3040';
  const allowedOrigins = new Set(
    appOrigin
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );

  // Guard state-changing cookie requests against cross-site, same-site subdomain, and form CSRF.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!MUTATING_METHODS.has(req.method)) {
      next();
      return;
    }

    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];

    const rawOrigin = req.headers.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    const hasValidOrigin = origin !== undefined && allowedOrigins.has(origin.trim());

    if (origin !== undefined && !hasValidOrigin) {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path,
      });
      return;
    }

    const rawSecFetchSite = req.headers['sec-fetch-site'];
    const secFetchSite = (Array.isArray(rawSecFetchSite) ? rawSecFetchSite[0] : rawSecFetchSite)
      ?.trim()
      .toLowerCase();
    if (secFetchSite === 'cross-site' || secFetchSite === 'same-site') {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path,
      });
      return;
    }

    const hasSessionCookie =
      typeof req.cookies === 'object' &&
      req.cookies !== null &&
      Object.prototype.hasOwnProperty.call(req.cookies, SESSION_COOKIE_NAME);

    if (hasSessionCookie && !hasValidOrigin && secFetchSite !== 'same-origin') {
      res.status(403).json({
        statusCode: 403,
        message: 'Недопустимый источник запроса',
        path,
      });
      return;
    }

    const rawContentType = req.headers['content-type'];
    const contentTypeHeader = Array.isArray(rawContentType) ? rawContentType[0] : rawContentType;
    if (contentTypeHeader !== undefined) {
      const mediaType = contentTypeHeader.split(';')[0]?.trim().toLowerCase();
      if (mediaType !== 'application/json') {
        res.status(415).json({
          statusCode: 415,
          message: 'Неподдерживаемый тип содержимого',
          path,
        });
        return;
      }
    } else {
      const rawContentLength = req.headers['content-length'];
      const contentLengthHeader = Array.isArray(rawContentLength)
        ? rawContentLength[0]
        : rawContentLength;
      const parsedLength =
        contentLengthHeader !== undefined ? Number(contentLengthHeader.trim()) : 0;
      const hasTransferEncoding = req.headers['transfer-encoding'] !== undefined;

      if (
        hasTransferEncoding ||
        (contentLengthHeader !== undefined && (!Number.isFinite(parsedLength) || parsedLength > 0))
      ) {
        res.status(415).json({
          statusCode: 415,
          message: 'Неподдерживаемый тип содержимого',
          path,
        });
        return;
      }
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
