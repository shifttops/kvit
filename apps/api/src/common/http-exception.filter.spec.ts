import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { GlobalExceptionFilter } from './http-exception.filter';

function createMockHost(reqOverrides: Record<string, unknown> = {}) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const req = {
    method: 'POST',
    url: '/api/v1/groups',
    originalUrl: '/api/v1/groups',
    ...reqOverrides,
  };
  const res = { status };
  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps NestJS HttpException with string or validation array messages', () => {
    const { host, status, json } = createMockHost({
      method: 'POST',
      originalUrl: '/api/v1/groups',
    });

    filter.catch(new BadRequestException(['Название обязательно']), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: ['Название обязательно'],
      path: '/api/v1/groups',
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs server-side 5xx HttpExceptions', () => {
    const { host, status, json } = createMockHost({
      method: 'GET',
      originalUrl: '/api/v1/groups',
    });

    filter.catch(new HttpException('Service failure', HttpStatus.BAD_GATEWAY), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_GATEWAY);
    expect(json).toHaveBeenCalledWith({
      statusCode: 502,
      message: 'Service failure',
      path: '/api/v1/groups',
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('maps Express PayloadTooLargeError (413 / entity.too.large) to 413 instead of 500', () => {
    const { host, status, json } = createMockHost({
      method: 'POST',
      originalUrl: '/api/v1/groups',
    });

    const payloadTooLarge = Object.assign(new Error('request entity too large'), {
      statusCode: 413,
      type: 'entity.too.large',
    });

    filter.catch(payloadTooLarge, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(json).toHaveBeenCalledWith({
      statusCode: 413,
      message: 'Слишком большой размер запроса',
      path: '/api/v1/groups',
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('maps exposed body-parser JSON syntax errors to 400', () => {
    const { host, status, json } = createMockHost({
      method: 'POST',
      originalUrl: '/api/v1/auth/login',
    });

    const parseError = Object.assign(new SyntaxError('Unexpected token'), {
      status: 400,
      expose: true,
      type: 'entity.parse.failed',
    });

    filter.catch(parseError, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'Некорректный JSON в теле запроса',
      path: '/api/v1/auth/login',
    });
  });

  it('strips query strings from path in error responses', () => {
    const { host, status, json } = createMockHost({
      method: 'GET',
      originalUrl: '/api/v1/invites/demo-token?secret=should-not-appear&utm=1',
    });

    filter.catch(new BadRequestException('Invalid request'), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'Invalid request',
      path: '/api/v1/invites/demo-token',
    });
  });

  it('returns generic 500 without leaking internal error details for unknown errors', () => {
    const { host, status, json } = createMockHost({
      method: 'GET',
      originalUrl: '/api/v1/groups/123?debug=1',
    });

    filter.catch(new Error('FATAL: password authentication failed for user kvit'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Внутренняя ошибка сервера',
      path: '/api/v1/groups/123',
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
