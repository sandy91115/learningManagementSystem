import Redis from 'ioredis';
import type { ICachePort } from '../ports/cache.port';

export interface RedisCacheOptions {
  url: string;
  keyPrefix: string;
  logger?: (message: string) => void;
}

export class RedisCacheAdapter implements ICachePort {
  private readonly client: Redis;
  private readonly log: (message: string) => void;
  private lastErrorLoggedAt = 0;

  constructor(options: RedisCacheOptions) {
    this.log = options.logger ?? ((msg) => console.warn(`[RedisCache:${options.keyPrefix}] ${msg}`));
    this.client = new Redis(options.url, {
      keyPrefix: options.keyPrefix,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2500,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });

    this.client.on('error', (err) => {
      const now = Date.now();
      if (now - this.lastErrorLoggedAt > 15_000) {
        this.lastErrorLoggedAt = now;
        this.log(`Redis unavailable: ${err.message}`);
      }
    });
  }

  private async ensureReady(): Promise<boolean> {
    if (this.client.status === 'ready') {
      return true;
    }
    if (this.client.status === 'wait') {
      try {
        await this.client.connect();
        return (this.client.status as string) === 'ready';
      } catch {
        return false;
      }
    }
    return false;
  }

  async get<T = string>(key: string): Promise<T | null> {
    if (!(await this.ensureReady())) return null;
    try {
      const raw = await this.client.get(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (!(await this.ensureReady())) return;
    try {
      const serialized = JSON.stringify(value);
      if (ttlSeconds && ttlSeconds > 0) {
        await this.client.set(key, serialized, 'EX', Math.ceil(ttlSeconds));
      } else {
        await this.client.set(key, serialized);
      }
    } catch {
      // Cache failures degrade gracefully to authoritative database state.
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0 || !(await this.ensureReady())) return;
    try {
      await this.client.del(...keys);
    } catch {
      // Ignore cache delete errors when Redis is offline.
    }
  }

  async getDel<T = string>(key: string): Promise<T | null> {
    if (!(await this.ensureReady())) return null;
    try {
      const raw = await this.client.getdel(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    if (!(await this.ensureReady())) return 0;
    try {
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, Math.ceil(ttlSeconds));
      }
      return count;
    } catch {
      return 0;
    }
  }

  async ping(): Promise<boolean> {
    if (!(await this.ensureReady())) return false;
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}
