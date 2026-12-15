export interface Config {
  databaseUrl: string;
  redisUrl: string;
  shippingApiUrl: string;
  shippingApiKey: string;
  paymentWebhookSecret: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    databaseUrl: env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/shopcore',
    redisUrl: env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    shippingApiUrl: env.SHIPPING_API_URL ?? 'https://api.shipfast.example/v2',
    shippingApiKey: env.SHIPPING_API_KEY ?? '',
    paymentWebhookSecret: env.PAYMENT_WEBHOOK_SECRET ?? '',
  };
}
