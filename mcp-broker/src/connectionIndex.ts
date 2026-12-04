import { DurableObject } from 'cloudflare:workers';

/** One per user: the connections they have, listed without reading eventually
 *  consistent KV. The caller must authenticate the owner before every RPC. */
export class ConnectionIndex extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS index_owner (id INTEGER PRIMARY KEY CHECK (id = 1), owner TEXT NOT NULL)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS connections (grant_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)');
  }

  private owner(): string | null {
    return this.ctx.storage.sql.exec<{ owner: string }>('SELECT owner FROM index_owner WHERE id = 1').toArray()[0]?.owner ?? null;
  }

  /** Idempotent registration; a revoked identifier can never be reintroduced. */
  register(owner: string, grant: string, client: string, createdAt: number): boolean {
    if (!owner || owner.length > 128 || !/^[A-Za-z0-9_-]{1,128}$/.test(grant) || !client || client.length > 2048 || !Number.isSafeInteger(createdAt) || createdAt < 0) return false;
    const bound = this.owner();
    if (bound && bound !== owner) return false;
    const rows = this.ctx.storage.sql.exec<{ client_id: string; created_at: number; revoked: number }>('SELECT client_id, created_at, revoked FROM connections WHERE grant_id = ?', grant).toArray();
    if (rows.length) return rows[0].revoked === 0 && rows[0].client_id === client && rows[0].created_at === createdAt;
    this.ctx.storage.transactionSync(() => {
      if (!bound) this.ctx.storage.sql.exec('INSERT INTO index_owner (id, owner) VALUES (1, ?)', owner);
      this.ctx.storage.sql.exec('INSERT INTO connections (grant_id, client_id, created_at) VALUES (?, ?, ?)', grant, client, createdAt);
    });
    return true;
  }

  revoke(owner: string, grant: string): boolean {
    if (this.owner() !== owner || !/^[A-Za-z0-9_-]{1,128}$/.test(grant)) return false;
    const rows = this.ctx.storage.sql.exec<{ grant_id: string }>('UPDATE connections SET revoked = 1 WHERE grant_id = ? RETURNING grant_id', grant).toArray();
    return rows.length === 1;
  }

  list(owner: string, after = '', limit = 50): { items: { id: string; clientId: string; createdAt: number }[]; nextCursor: string | null } | null {
    if (!owner || (this.owner() && this.owner() !== owner) || (after && !/^[A-Za-z0-9_-]{1,128}$/.test(after)) || !Number.isInteger(limit) || limit < 1 || limit > 100) return null;
    const rows = this.ctx.storage.sql.exec<{ grant_id: string; client_id: string; created_at: number }>('SELECT grant_id, client_id, created_at FROM connections WHERE revoked = 0 AND grant_id > ? ORDER BY grant_id LIMIT ?', after, limit + 1).toArray();
    const items = rows.slice(0, limit).map((row) => ({ id: row.grant_id, clientId: row.client_id, createdAt: row.created_at }));
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  }
}
