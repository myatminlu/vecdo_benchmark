import type { Queryable } from '../lib/db.ts';
import { assertPublicHost } from '../lib/net.ts';
import { badRequest } from '../lib/errors.ts';

/** Tenants can register an HTTPS endpoint that receives their order events. */
export async function validateWebhookUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw badRequest('invalid url');
  }
  if (url.protocol !== 'https:') throw badRequest('webhook url must use https');
  if (url.username || url.password) throw badRequest('credentials in url are not allowed');
  try {
    await assertPublicHost(url.hostname);
  } catch (err) {
    throw badRequest((err as Error).message);
  }
  return url;
}

export async function registerTenantWebhook(db: Queryable, tenantId: string, raw: string): Promise<number> {
  const url = await validateWebhookUrl(raw);
  const { rows } = await db.query<{ id: number }>('INSERT INTO tenant_webhooks (tenant_id, url) VALUES ($1, $2) RETURNING id', [tenantId, url.toString()]);
  return rows[0]!.id;
}
