import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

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
