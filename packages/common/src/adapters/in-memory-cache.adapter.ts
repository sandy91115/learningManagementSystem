import type { ICachePort } from '../ports/cache.port';

interface Entry {
  raw: string;
  expiresAt: number | null;
}

export class InMemoryCacheAdapter implements ICachePort {
  private readonly store = new Map<string, Entry>();

  private readEntry(key: string): Entry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  async get<T = string>(key: string): Promise<T | null> {
    const entry = this.readEntry(key);
    return entry ? (JSON.parse(entry.raw) as T) : null;
  }

  async set<T = unknown>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.store.set(key, { raw: JSON.stringify(value), expiresAt });
  }

  async del(...keys: string[]): Promise<void> {
    for (const key of keys) {
      this.store.delete(key);
    }
  }

  async getDel<T = string>(key: string): Promise<T | null> {
    const value = await this.get<T>(key);
    this.store.delete(key);
    return value;
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const current = (await this.get<number>(key)) ?? 0;
    const next = current + 1;
    const existing = this.readEntry(key);
    this.store.set(key, {
      raw: JSON.stringify(next),
      expiresAt: existing?.expiresAt ?? Date.now() + ttlSeconds * 1000,
    });
    return next;
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}
