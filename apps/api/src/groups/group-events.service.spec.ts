import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import type { RedisService } from '../redis/redis.service';
import {
  GroupEventsService,
  type GroupRealtimeEvent,
  MAX_STREAMS_PER_USER,
} from './group-events.service';

interface MockSubscriber extends EventEmitter {
  subscribe: jest.Mock<Promise<number>, [string]>;
  unsubscribe: jest.Mock<Promise<number>, [string]>;
  quit: jest.Mock<Promise<'OK'>, []>;
  disconnect: jest.Mock<void, []>;
}

function createMockSubscriber(): MockSubscriber {
  const emitter = new EventEmitter() as MockSubscriber;
  emitter.subscribe = jest.fn().mockResolvedValue(1);
  emitter.unsubscribe = jest.fn().mockResolvedValue(0);
  emitter.quit = jest.fn().mockResolvedValue('OK');
  emitter.disconnect = jest.fn();
  return emitter;
}

describe('GroupEventsService', () => {
  let subscriber: MockSubscriber;
  let publishMock: jest.Mock<Promise<number>, [string, string]>;
  let service: GroupEventsService;

  beforeEach(() => {
    subscriber = createMockSubscriber();
    publishMock = jest.fn().mockResolvedValue(1);
    const redisService = {
      createSubscriber: jest.fn(() => subscriber as unknown as Redis),
      getClient: jest.fn(() => ({ publish: publishMock }) as unknown as Redis),
    } as unknown as RedisService;

    service = new GroupEventsService(redisService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('ref-counts Redis channel subscribe and unsubscribe across multiple group and user listeners', () => {
    const g1 = jest.fn();
    const g2 = jest.fn();
    const u1 = jest.fn();

    const unsubG1 = service.subscribeGroup('group-1', g1);
    const unsubG2 = service.subscribeGroup('group-1', g2);
    const unsubU1 = service.subscribeUser('user-1', u1);

    expect(subscriber.subscribe).toHaveBeenCalledTimes(2);
    expect(subscriber.subscribe).toHaveBeenNthCalledWith(1, 'kvit:evt:group:group-1');
    expect(subscriber.subscribe).toHaveBeenNthCalledWith(2, 'kvit:evt:user:user-1');

    // Unsubscribing one of two listeners must not unsubscribe Redis channel yet; double-call is safe.
    unsubG1();
    unsubG1();
    expect(subscriber.unsubscribe).not.toHaveBeenCalled();

    // Unsubscribing the last listener on each channel unsubscribes from Redis once.
    unsubG2();
    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriber.unsubscribe).toHaveBeenCalledWith('kvit:evt:group:group-1');

    unsubU1();
    expect(subscriber.unsubscribe).toHaveBeenCalledTimes(2);
    expect(subscriber.unsubscribe).toHaveBeenNthCalledWith(2, 'kvit:evt:user:user-1');
  });

  it('dispatches valid Redis messages only to matching channel listeners and isolates listener/parse errors', () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const failingListener = jest.fn(() => {
      throw new Error('broken socket');
    });
    const healthyListener = jest.fn();
    const otherGroupListener = jest.fn();

    service.subscribeGroup('group-a', failingListener);
    service.subscribeGroup('group-a', healthyListener);
    service.subscribeGroup('group-b', otherGroupListener);

    const payload: GroupRealtimeEvent = {
      type: 'expense.created',
      groupId: 'group-a',
      ts: '2026-12-29T12:00:00.000Z',
    };

    subscriber.emit('message', 'kvit:evt:group:group-a', JSON.stringify(payload));

    expect(failingListener).toHaveBeenCalledWith(payload);
    expect(healthyListener).toHaveBeenCalledWith(payload);
    expect(otherGroupListener).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('broken socket'));

    // Malformed JSON and invalid event shape are ignored without throwing.
    subscriber.emit('message', 'kvit:evt:group:group-a', '{not-json');
    subscriber.emit('message', 'kvit:evt:group:group-a', JSON.stringify({ type: 'unknown' }));
    expect(healthyListener).toHaveBeenCalledTimes(1);
  });

  it('publishes minimal non-PII payload to group channel and deduplicated user channels', async () => {
    await service.publishGroupEvent('settlement.created', 'group-42', [
      'user-1',
      'user-2',
      'user-1',
    ]);

    expect(publishMock).toHaveBeenCalledTimes(3);
    const publishedChannels = publishMock.mock.calls.map(([ch]) => ch);
    expect(publishedChannels).toEqual([
      'kvit:evt:group:group-42',
      'kvit:evt:user:user-1',
      'kvit:evt:user:user-2',
    ]);

    const parsed = JSON.parse(publishMock.mock.calls[0][1]) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['groupId', 'ts', 'type']);
    expect(parsed.type).toBe('settlement.created');
    expect(parsed.groupId).toBe('group-42');
    expect(typeof parsed.ts).toBe('string');
  });

  it('isolates Redis publish errors so committed mutations never fail', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    publishMock.mockRejectedValueOnce(new Error('redis down'));

    await expect(
      service.publishGroupEvent('expense.updated', 'group-9', ['user-1'])
    ).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('redis down'));
  });

  it('caps concurrent streams per user by closing the oldest stream first', () => {
    const cleanups: jest.Mock[] = [];
    for (let i = 0; i < MAX_STREAMS_PER_USER; i++) {
      const cleanup = jest.fn();
      cleanups.push(cleanup);
      service.registerStream('user-cap', cleanup);
    }

    const otherUserCleanup = jest.fn();
    service.registerStream('user-other', otherUserCleanup);

    for (const c of cleanups) {
      expect(c).not.toHaveBeenCalled();
    }

    const newestCleanup = jest.fn();
    service.registerStream('user-cap', newestCleanup);

    expect(cleanups[0]).toHaveBeenCalledTimes(1);
    for (let i = 1; i < cleanups.length; i++) {
      expect(cleanups[i]).not.toHaveBeenCalled();
    }
    expect(newestCleanup).not.toHaveBeenCalled();
    expect(otherUserCleanup).not.toHaveBeenCalled();
  });

  it('cleans up all active streams and quits subscriber cleanly on onModuleDestroy', async () => {
    const cleanupA = jest.fn();
    const cleanupB = jest.fn();
    service.registerStream('user-a', cleanupA);
    service.registerStream('user-b', cleanupB);

    await service.onModuleDestroy();

    expect(cleanupA).toHaveBeenCalledTimes(1);
    expect(cleanupB).toHaveBeenCalledTimes(1);
    expect(subscriber.quit).toHaveBeenCalledTimes(1);
    expect(subscriber.disconnect).not.toHaveBeenCalled();
  });

  it('falls back to subscriber.disconnect when subscriber.quit fails on shutdown', async () => {
    subscriber.quit.mockRejectedValueOnce(new Error('connection closed'));

    await service.onModuleDestroy();

    expect(subscriber.quit).toHaveBeenCalledTimes(1);
    expect(subscriber.disconnect).toHaveBeenCalledTimes(1);
  });
});
