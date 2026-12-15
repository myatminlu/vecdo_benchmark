import { Redis } from 'ioredis';

export type { Redis };

export function createRedis(url: string, keyPrefix = ''): Redis {
  return new Redis(url, { keyPrefix, maxRetriesPerRequest: 2, lazyConnect: false });
}
