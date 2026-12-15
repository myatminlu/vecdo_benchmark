import { randomBytes } from 'node:crypto';
import { createRedis, type Redis } from '../../src/lib/redis.ts';

export const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';

export interface TestRedis {
  redis: Redis;
  prefix: string;
  close(): Promise<void>;
}

export async function setupTestRedis(): Promise<TestRedis> {
  const prefix = `test:${randomBytes(4).toString('hex')}:`;
  const redis = createRedis(REDIS_URL, prefix);
  return {
    redis,
    prefix,
    async close() {
      const raw = createRedis(REDIS_URL);
      const keys = await raw.keys(`${prefix}*`);
      if (keys.length) await raw.del(...keys);
      raw.disconnect();
      redis.disconnect();
    },
  };
}
