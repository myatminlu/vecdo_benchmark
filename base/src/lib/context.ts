import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  tenantId: string;
  requestId: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/** The tenant of the current request or job. Throws outside a tenant scope. */
export function currentTenant(): string {
  const ctx = storage.getStore();
  if (!ctx) throw new Error('currentTenant() called outside a tenant context');
  return ctx.tenantId;
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}
