import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import { RedisService } from '../redis/redis.service';

export type GroupEventType =
  | 'group.created'
  | 'group.updated'
  | 'invite.rotated'
  | 'member.joined'
  | 'expense.created'
  | 'expense.updated'
  | 'expense.deleted'
  | 'settlement.created'
  | 'settlement.deleted';

export interface GroupRealtimeEvent {
  type: GroupEventType;
  groupId: string;
  ts: string;
}

export type GroupEventListener = (evt: GroupRealtimeEvent) => void;

export const MAX_STREAMS_PER_USER = 12;

const GROUP_CHANNEL_PREFIX = 'kvit:evt:group:';
const USER_CHANNEL_PREFIX = 'kvit:evt:user:';
const SUBSCRIBER_QUIT_TIMEOUT_MS = 1_000;
const SUBSCRIBE_READY_TIMEOUT_MS = 1_000;

const VALID_EVENT_TYPES = new Set<string>([
  'group.created',
  'group.updated',
  'invite.rotated',
  'member.joined',
  'expense.created',
  'expense.updated',
  'expense.deleted',
  'settlement.created',
  'settlement.deleted',
]);

interface ListenerEntry {
  listener: GroupEventListener;
}

function isGroupRealtimeEvent(value: unknown): value is GroupRealtimeEvent {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.type === 'string' &&
    VALID_EVENT_TYPES.has(candidate.type) &&
    typeof candidate.groupId === 'string' &&
    typeof candidate.ts === 'string'
  );
}

@Injectable()
export class GroupEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(GroupEventsService.name);
  private subscriber: Redis | null;
  private readonly channelListeners = new Map<string, Set<ListenerEntry>>();
  private readonly pendingSubscriptions = new Map<string, Promise<void>>();
  private readonly activeCleanups = new Set<() => void>();
  private readonly userStreams = new Map<string, Set<() => void>>();
  private shuttingDown = false;

  constructor(private readonly redisService: RedisService) {
    this.subscriber = this.redisService.createSubscriber();
    this.subscriber.on('error', (err: Error) => {
      this.logger.error(`Redis subscriber connection error: ${err.message}`);
    });
    this.subscriber.on('message', (channel: string, raw: string) => {
      this.handleMessage(channel, raw);
    });
  }

  subscribeGroup(groupId: string, listener: GroupEventListener): () => void {
    return this.subscribeChannel(this.groupChannel(groupId), listener);
  }

  subscribeUser(userId: string, listener: GroupEventListener): () => void {
    return this.subscribeChannel(this.userChannel(userId), listener);
  }

  async waitForGroupChannel(groupId: string): Promise<void> {
    await this.waitForChannel(this.groupChannel(groupId));
  }

  async waitForUserChannel(userId: string): Promise<void> {
    await this.waitForChannel(this.userChannel(userId));
  }

  registerStream(userId: string, cleanup: () => void): () => void {
    if (this.shuttingDown) {
      try {
        cleanup();
      } catch (err: unknown) {
        this.logger.warn(
          `Error closing rejected SSE stream during shutdown: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      return () => undefined;
    }

    let streams = this.userStreams.get(userId);
    if (!streams) {
      streams = new Set<() => void>();
      this.userStreams.set(userId, streams);
    }

    while (streams.size >= MAX_STREAMS_PER_USER) {
      const oldest = streams.values().next().value;
      if (!oldest) {
        break;
      }
      streams.delete(oldest);
      this.activeCleanups.delete(oldest);
      try {
        oldest();
      } catch (err: unknown) {
        this.logger.warn(
          `Error closing oldest SSE stream for user ${userId}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    streams.add(cleanup);
    this.activeCleanups.add(cleanup);

    let registered = true;
    return () => {
      if (!registered) {
        return;
      }
      registered = false;
      this.activeCleanups.delete(cleanup);
      const userSet = this.userStreams.get(userId);
      if (userSet) {
        userSet.delete(cleanup);
        if (userSet.size === 0) {
          this.userStreams.delete(userId);
        }
      }
    };
  }

  async publishGroupEvent(
    type: GroupEventType,
    groupId: string,
    memberUserIds: string[] = []
  ): Promise<void> {
    const event: GroupRealtimeEvent = {
      type,
      groupId,
      ts: new Date().toISOString(),
    };
    const serialized = JSON.stringify(event);

    const channels = new Set<string>([this.groupChannel(groupId)]);
    for (const userId of memberUserIds) {
      if (userId) {
        channels.add(this.userChannel(userId));
      }
    }

    try {
      const client = this.redisService.getClient();
      await Promise.all(Array.from(channels, (channel) => client.publish(channel, serialized)));
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to publish realtime event ${type} for group ${groupId}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;

    const cleanups = Array.from(this.activeCleanups);
    this.activeCleanups.clear();
    this.userStreams.clear();
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch (err: unknown) {
        this.logger.warn(
          `Error while closing SSE stream on shutdown: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    this.channelListeners.clear();
    this.pendingSubscriptions.clear();

    const sub = this.subscriber;
    this.subscriber = null;
    if (!sub) {
      return;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        sub.quit(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error('Redis subscriber quit timed out')),
            SUBSCRIBER_QUIT_TIMEOUT_MS
          );
          timer.unref();
        }),
      ]);
    } catch {
      sub.disconnect();
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private groupChannel(groupId: string): string {
    return `${GROUP_CHANNEL_PREFIX}${groupId}`;
  }

  private userChannel(userId: string): string {
    return `${USER_CHANNEL_PREFIX}${userId}`;
  }

  private subscribeChannel(channel: string, listener: GroupEventListener): () => void {
    if (this.shuttingDown || !this.subscriber) {
      return () => undefined;
    }

    let listeners = this.channelListeners.get(channel);
    const isFirst = !listeners;
    if (!listeners) {
      listeners = new Set<ListenerEntry>();
      this.channelListeners.set(channel, listeners);
    }

    const entry: ListenerEntry = { listener };
    listeners.add(entry);

    if (isFirst) {
      const subPromise = this.subscriber
        .subscribe(channel)
        .then(() => undefined)
        .catch((err: unknown) => {
          this.logger.warn(
            `Failed to subscribe to Redis channel ${channel}: ${err instanceof Error ? err.message : String(err)}`
          );
        })
        .finally(() => {
          if (this.pendingSubscriptions.get(channel) === subPromise) {
            this.pendingSubscriptions.delete(channel);
          }
        });
      this.pendingSubscriptions.set(channel, subPromise);
    }

    let active = true;
    return () => {
      if (!active) {
        return;
      }
      active = false;

      const currentListeners = this.channelListeners.get(channel);
      if (!currentListeners) {
        return;
      }
      currentListeners.delete(entry);
      if (currentListeners.size > 0) {
        return;
      }

      this.channelListeners.delete(channel);
      this.pendingSubscriptions.delete(channel);

      if (!this.shuttingDown && this.subscriber) {
        void this.subscriber.unsubscribe(channel).catch((err: unknown) => {
          this.logger.warn(
            `Failed to unsubscribe from Redis channel ${channel}: ${err instanceof Error ? err.message : String(err)}`
          );
        });
      }
    };
  }

  private async waitForChannel(channel: string): Promise<void> {
    const pending = this.pendingSubscriptions.get(channel);
    if (!pending) {
      return;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        pending,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, SUBSCRIBE_READY_TIMEOUT_MS);
          timer.unref();
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private handleMessage(channel: string, raw: string): void {
    const listeners = this.channelListeners.get(channel);
    if (!listeners || listeners.size === 0) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err: unknown) {
      this.logger.warn(
        `Ignoring malformed realtime payload on channel ${channel}: ${err instanceof Error ? err.message : String(err)}`
      );
      return;
    }

    if (!isGroupRealtimeEvent(parsed)) {
      this.logger.warn(`Ignoring realtime payload with invalid shape on channel ${channel}`);
      return;
    }

    for (const entry of Array.from(listeners)) {
      try {
        entry.listener(parsed);
      } catch (err: unknown) {
        this.logger.warn(
          `Realtime listener error on channel ${channel}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }
}
