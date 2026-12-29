import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface HttpLikeError {
  statusCode?: unknown;
  status?: unknown;
  expose?: unknown;
  type?: unknown;
  message?: unknown;
}

function extractClientHttpError(exception: unknown): { status: number; message: string } | null {
  if (typeof exception !== 'object' || exception === null) {
    return null;
  }

  const err = exception as HttpLikeError;
  const rawStatus =
    typeof err.statusCode === 'number'
      ? err.statusCode
      : typeof err.status === 'number'
        ? err.status
        : null;

  if (rawStatus === null || !Number.isInteger(rawStatus) || rawStatus < 400 || rawStatus >= 500) {
    return null;
  }

  if (rawStatus === HttpStatus.PAYLOAD_TOO_LARGE || err.type === 'entity.too.large') {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      message: 'Слишком большой размер запроса',
    };
  }

  if (err.expose !== true) {
    return null;
  }

  if (err.type === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      message: 'Некорректный JSON в теле запроса',
    };
  }

  const message =
    typeof err.message === 'string' && err.message.trim().length > 0
      ? err.message
      : 'Некорректный запрос';

  return { status: rawStatus, message };
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const safePath = (req.originalUrl ?? req.url ?? '').split('?')[0];

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : typeof body === 'object' && body !== null && 'message' in body
            ? (body as { message: string | string[] }).message
            : exception.message;

      if (status >= 500) {
        this.logger.error(`${req.method} ${safePath} -> ${status}`, exception.stack);
      }

      res.status(status).json({
        statusCode: status,
        message,
        path: safePath,
      });
      return;
    }

    const clientError = extractClientHttpError(exception);
    if (clientError) {
      res.status(clientError.status).json({
        statusCode: clientError.status,
        message: clientError.message,
        path: safePath,
      });
      return;
    }

    this.logger.error(
      `${req.method} ${safePath} -> 500`,
      exception instanceof Error ? exception.stack : String(exception)
    );

    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Внутренняя ошибка сервера',
      path: safePath,
    });
  }
}
