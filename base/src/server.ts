import { loadConfig } from './lib/config.ts';
import { createPool } from './lib/db.ts';
import { createRedis } from './lib/redis.ts';
import { buildApp } from './app.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl, { max: 20 });
const redis = createRedis(config.redisUrl);
const app = buildApp({ pool, redis, config });

await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });
