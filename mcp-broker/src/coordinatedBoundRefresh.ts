import { openSession, sealSession } from './sessionEnvelope.js';
import type { UpstreamSession } from './upstream.js';

type Coordinator = {
  startBoundRefresh(owner: string, client: string, operation: string, digest: string): Promise<string | null>;
  completeBoundRefresh(owner: string, operation: string, sealed: string): Promise<boolean>;
  failRefresh(owner: string, operation: string): Promise<boolean>;
};

/** Caller binds these identities to the provider-verified refresh request. */
export async function coordinatedBoundRefresh(coordinator: Coordinator, key: string, owner: string, grant: string, client: string, digest: string, exchange: (session: UpstreamSession) => Promise<UpstreamSession>): Promise<boolean> {
  const operation = crypto.randomUUID();
  const sealed = await coordinator.startBoundRefresh(owner, client, operation, digest);
  if (!sealed) return false;
  try {
    const next = await exchange(await openSession(key, owner, grant, sealed));
    return await coordinator.completeBoundRefresh(owner, operation, await sealSession(key, owner, grant, next));
  } catch {
    try { await coordinator.failRefresh(owner, operation); } catch { /* Remain fail-closed. */ }
    return false;
  }
}
