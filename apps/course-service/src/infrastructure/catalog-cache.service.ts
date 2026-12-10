import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, type ICachePort } from '@lokshala/common';

const VERSION_KEY = 'catalog:version';
const DEFAULT_TTL_SECONDS = 120;

@Injectable()
export class CatalogCacheService {
  constructor(@Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort) {}

  async getOrSet<T>(cacheKey: string, factory: () => Promise<T>, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<T> {
    const version = (await this.cache.get<number>(VERSION_KEY)) ?? 1;
    const namespaced = `catalog:v${version}:${cacheKey}`;
    const cached = await this.cache.get<T>(namespaced);
    if (cached !== null) {
      return cached;
    }
    const fresh = await factory();
    await this.cache.set(namespaced, fresh, ttlSeconds);
    return fresh;
  }

  async invalidate(): Promise<void> {
    const current = (await this.cache.get<number>(VERSION_KEY)) ?? 1;
    await this.cache.set(VERSION_KEY, Math.max(current + 1, Date.now()));
  }
}
