import { sameApp, type RegisteredClient } from './sameApp.js';

type Listed = { id: string; clientId: string; createdAt: number };
type Deps = {
  /** One page of the owner's live connections, from the per-user index. */
  list(cursor: string): Promise<{ items: Listed[]; nextCursor: string | null } | null>;
  client(clientId: string): Promise<RegisteredClient | null>;
  /** Durable denial first, then provider cleanup; true once denied. */
  revoke(grant: string): Promise<boolean>;
};
const MAX_PAGES = 20;

/**
 * Connecting an app again replaces its earlier connections (River's decision).
 *
 * Called once the new connection has its first tokens, never at sign-in: someone
 * who abandons a sign-in halfway keeps the connection they already had. Only
 * connections made no later than this one are replaced, so a stale sign-in that
 * finishes late cannot take down a newer connection.
 *
 * It never undoes the new connection. A connection that cannot be revoked now is
 * left in place and stays listed, for the person to disconnect themselves.
 * Returns the connections it replaced.
 */
export async function replacePriorConnections(grant: string, deps: Deps): Promise<string[]> {
  const all: Listed[] = [];
  let cursor = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const listed = await deps.list(cursor);
    if (!listed) return [];
    all.push(...listed.items);
    if (!listed.nextCursor) break;
    cursor = listed.nextCursor;
  }
  const current = all.find((item) => item.id === grant);
  if (!current) return [];
  const app = await deps.client(current.clientId);
  if (!app) return [];
  const replaced: string[] = [];
  const clients = new Map<string, RegisteredClient | null>([[current.clientId, app]]);
  for (const item of all) {
    if (item.id === grant || item.createdAt > current.createdAt) continue;
    if (!clients.has(item.clientId)) clients.set(item.clientId, await deps.client(item.clientId).catch(() => null));
    const other = clients.get(item.clientId);
    if (!other || !sameApp(app, other)) continue;
    if (await deps.revoke(item.id).catch(() => false)) replaced.push(item.id);
  }
  return replaced;
}
