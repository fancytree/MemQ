import { DurableObject } from 'cloudflare:workers';
import { abandonRefresh, beginRefresh, finishRefresh, pendingExpired, permitsRequest, requireReconnect, revokeGrant, type GrantState } from './grantState.js';

/**
 * One per connection: the strongly consistent record of whether it may be used.
 * Production runs every OAuth path through it (BROKER_COORDINATED). Callers must
 * encrypt and authenticate sessions before RPC; it never sees a raw credential.
 */
type RecordValue = { state: GrantState; sealedSession: string | null; clientId?: string; pendingExpiresAt?: number; grantCleanupAt?: number; refreshDeadline?: number; refreshBounds?: { expires: number; retained: number }; boundRefresh?: boolean; currentRefreshDigest?: string };
const REFRESH_TIMEOUT_MS = 2 * 60_000;
export class GrantCoordinator extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS grant_state (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS pending_revocations (digest TEXT PRIMARY KEY, owner TEXT NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS issued_tokens (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL, retained INTEGER NOT NULL)');
    const columns = this.ctx.storage.sql.exec<{ name: string }>('PRAGMA table_info(issued_tokens)').toArray();
    if (!columns.some(column => column.name === 'retained')) this.ctx.storage.sql.exec('ALTER TABLE issued_tokens ADD COLUMN retained INTEGER NOT NULL DEFAULT 0');
  }

  private read(): RecordValue | null {
    const rows = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM grant_state WHERE id = 1').toArray();
    return rows.length ? JSON.parse(rows[0].value) as RecordValue : null;
  }

  private write(record: RecordValue): void {
    this.ctx.storage.sql.exec('INSERT INTO grant_state (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value', JSON.stringify(record));
  }

  /** A timed-out exchange may already have rotated upstream credentials. */
  private expireInterruptedRefresh(record: RecordValue | null): RecordValue | null {
    if (!record || (record.state.status !== 'refreshing' && record.state.status !== 'issuing')) return record;
    if (typeof record.refreshDeadline === 'number' && record.refreshDeadline > Date.now()) return record;
    const state = requireReconnect(record.state, record.state.owner);
    if (!state) return record;
    const expired = { ...record, state, sealedSession: null, refreshDeadline: undefined };
    this.write(expired);
    return expired;
  }

  // Callers must authenticate and bind the grant identity before invoking RPC.
  async initialize(owner: string, sealedSession: string, clientId?: string, pending = false, boundRefresh = false): Promise<boolean> {
    if (!owner || !sealedSession || this.read() || (clientId !== undefined && (!clientId || clientId.length > 2048)) || (pending && !clientId)) return false;
    const pendingExpiresAt = pending ? Date.now() + 10 * 60_000 : undefined;
    this.write({ state: { status: pending ? 'pending' : 'active', owner, generation: 0 }, sealedSession, clientId, pendingExpiresAt, boundRefresh });
    if (pendingExpiresAt) {
      try { await this.ctx.storage.setAlarm(pendingExpiresAt); }
      catch { this.revoke(owner); return false; }
    }
    return true;
  }

  /** Claim a preinitialized authorization code at most once. */
  claimAuthorization(owner: string, clientId: string): boolean {
    const record = this.read();
    if (!record || record.state.status !== 'pending' || record.state.owner !== owner || record.clientId !== clientId) return false;
    if (pendingExpired(record.state, record.pendingExpiresAt, Date.now())) { this.revoke(owner); return false; }
    this.write({ ...record, state: { status: 'active', owner, generation: record.state.generation } });
    return true;
  }

  async alarm(): Promise<void> {
    const record = this.expireInterruptedRefresh(this.read());
    if (!record || record.state.status === 'revoked') return;
    const cleanup = record.state.status === 'pending' ? record.pendingExpiresAt : (record.grantCleanupAt ?? record.pendingExpiresAt);
    const deadline = (record.state.status === 'refreshing' || record.state.status === 'issuing') && typeof record.refreshDeadline === 'number'
      ? Math.min(record.refreshDeadline, cleanup ?? record.refreshDeadline) : cleanup;
    if (typeof deadline !== 'number' || !Number.isFinite(deadline) || deadline <= Date.now()) {
      this.revoke(record.state.owner);
      return;
    }
    await this.ctx.storage.setAlarm(deadline);
  }

  /** Record only hashes of tokens just issued by the verified provider. */
  async registerIssuedTokens(owner: string, tokens: { digest: string; expires: number; retained: number; kind: 'access' | 'refresh' }[]): Promise<boolean> {
    const record = this.expireInterruptedRefresh(this.read());
    const now = Date.now();
    if (!record || !record.clientId || record.state.owner !== owner || !(permitsRequest(record.state, owner) || (record.boundRefresh && record.state.status === 'issuing')) || tokens.length < 1 || tokens.length > 2 ||
        tokens[0].kind !== 'access' || (tokens.length === 2 && tokens[1].kind !== 'refresh') ||
        tokens.some(token => !/^[a-f0-9]{64}$/.test(token.digest) || !Number.isSafeInteger(token.expires) || !Number.isSafeInteger(token.retained) || token.expires <= now || token.retained < token.expires || token.retained > now + 31 * 86400_000) ||
        new Set(tokens.map(token => token.digest)).size !== tokens.length) return false;
    const refresh = tokens[1];
    if (record.boundRefresh && (!refresh || (record.state.status === 'active' && record.currentRefreshDigest))) return false;
    const bounds = refresh && (record.refreshBounds || { expires: refresh.expires, retained: refresh.retained });
    if (bounds && (bounds.expires <= now || bounds.retained < bounds.expires)) return false;
    const grantCleanupAt = Math.max(record.grantCleanupAt || 0, tokens[0].retained, bounds?.retained || 0);
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('DELETE FROM issued_tokens WHERE retained <= ?', now);
      if (!refresh || !bounds) this.ctx.storage.sql.exec('INSERT OR REPLACE INTO issued_tokens (digest, expires, retained) VALUES (?, ?, ?)', tokens[0].digest, tokens[0].expires, tokens[0].retained);
      else {
        this.ctx.storage.sql.exec('INSERT OR REPLACE INTO issued_tokens (digest, expires, retained) VALUES (?, ?, ?), (?, ?, ?)', tokens[0].digest, tokens[0].expires, tokens[0].retained, refresh.digest, bounds.expires, bounds.retained);
      }
      const nextState: GrantState = record.boundRefresh && record.state.status === 'issuing' ? { status: 'active', owner, generation: record.state.generation } : record.state;
      this.write({ ...record, state: nextState, pendingExpiresAt: undefined, refreshDeadline: undefined, grantCleanupAt, ...(bounds ? { refreshBounds: bounds } : {}), ...(record.boundRefresh && refresh ? { currentRefreshDigest: refresh.digest } : {}) });
    });
    try { await this.ctx.storage.setAlarm(grantCleanupAt); }
    catch { this.revoke(owner); return false; }
    const current = this.read();
    return !!current && permitsRequest(current.state, owner) && (!record.boundRefresh || current.currentRefreshDigest === refresh?.digest);
  }

  /** Check only a hash, bound to the verified owner and client. */
  hasIssuedToken(owner: string, client: string, digest: string): boolean {
    const record = this.read();
    if (!record || record.state.owner !== owner || record.clientId !== client || !/^[a-f0-9]{64}$/.test(digest)) return false;
    const rows = this.ctx.storage.sql.exec<{ expires: number; retained: number }>('SELECT expires, retained FROM issued_tokens WHERE digest = ?', digest).toArray();
    if (!rows.length || rows[0].retained <= Date.now()) return false;
    // The exact provider issue time is not exposed. Fail closed inside the
    // interval where the token may or may not have expired.
    if (rows[0].expires <= Date.now()) throw new Error('Token expiry uncertain');
    return true;
  }

  allows(owner: string): boolean {
    const record = this.read();
    return record !== null && permitsRequest(record.state, owner);
  }

  /** KV listings can be stale; expose only coordinator-confirmed grant state. */
  listingState(owner: string): 'active' | 'pending' | 'refreshing' | 'reconnect' | 'revoked' | 'unknown' {
    const record = this.expireInterruptedRefresh(this.read());
    if (!record || record.state.owner !== owner) return 'unknown';
    if (record.state.status === 'revoked') return 'revoked';
    if (pendingExpired(record.state, record.pendingExpiresAt, Date.now())) {
      this.revoke(owner);
      return 'revoked';
    }
    if (record.state.status === 'refreshing') return 'refreshing';
    if (record.state.status === 'issuing') return 'reconnect';
    if (record.state.status === 'pending' || record.state.status === 'active' || record.state.status === 'reconnect') return record.state.status;
    return 'unknown';
  }

  /** Internal RPC only; the calling Worker must first verify the bearer token. */
  sessionForRequest(owner: string): string | null {
    const record = this.read();
    return record && permitsRequest(record.state, owner) ? record.sealedSession : null;
  }

  /** Store only a token hash, after the Worker has matched the provider record. */
  prepareRevocation(owner: string, digest: string, client: string): boolean {
    const record = this.read();
    if (!record || record.state.owner !== owner || !/^[a-f0-9]{64}$/.test(digest) || !client || client.length > 2048) return false;
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM pending_revocations WHERE expires <= ?', now);
    this.ctx.storage.sql.exec('INSERT OR IGNORE INTO pending_revocations (digest, owner, client, expires) VALUES (?, ?, ?, ?)', digest, owner, client, now + 30 * 86400_000);
    return this.hasPreparedRevocation(owner, digest, client);
  }

  hasPreparedRevocation(owner: string, digest: string, client: string): boolean {
    const record = this.read();
    if (!record || record.state.owner !== owner) return false;
    return this.ctx.storage.sql.exec('SELECT digest FROM pending_revocations WHERE digest = ? AND owner = ? AND client = ? AND expires > ?', digest, owner, client, Date.now()).toArray().length === 1;
  }

  async startRefresh(owner: string, operation: string): Promise<string | null> {
    const record = this.read();
    const next = record && beginRefresh(record.state, owner, operation);
    if (!next || !record?.sealedSession) return null;
    const refreshDeadline = Date.now() + REFRESH_TIMEOUT_MS;
    this.write({ ...record, state: next, refreshDeadline });
    try { await this.ctx.storage.setAlarm(Math.min(refreshDeadline, record.grantCleanupAt ?? record.pendingExpiresAt ?? refreshDeadline)); }
    catch { this.failRefresh(owner, operation); return null; }
    // Another RPC may revoke the grant while the alarm write is in flight.
    const current = this.expireInterruptedRefresh(this.read());
    return current?.state.status === 'refreshing' && current.state.owner === owner && current.state.operation === operation ? current.sealedSession : null;
  }

  /** Only the current verified client refresh token may start a rotation. */
  async startBoundRefresh(owner: string, client: string, operation: string, digest: string): Promise<string | null> {
    const record = this.read();
    if (!record?.boundRefresh || record.clientId !== client || record.currentRefreshDigest !== digest || !/^[a-f0-9]{64}$/.test(digest)) return null;
    return this.startRefresh(owner, operation);
  }

  /** Remain fail-closed until the provider's new tokens are durably registered. */
  completeBoundRefresh(owner: string, operation: string, sealedSession: string): boolean {
    const record = this.expireInterruptedRefresh(this.read());
    if (!record?.boundRefresh || record.state.owner !== owner || record.state.status !== 'refreshing' || record.state.operation !== operation || !sealedSession) return false;
    this.write({ ...record, state: { status: 'issuing', owner, generation: record.state.generation + 1, operation }, sealedSession });
    return true;
  }

  completeRefresh(owner: string, operation: string, sealedSession: string): boolean {
    const record = this.expireInterruptedRefresh(this.read());
    const next = record && finishRefresh(record.state, owner, operation);
    if (!next || !sealedSession) return false;
    this.write({ ...record, state: next, sealedSession, refreshDeadline: undefined });
    return true;
  }

  failRefresh(owner: string, operation: string): boolean {
    const record = this.read();
    const next = record && abandonRefresh(record.state, owner, operation);
    if (!next) return false;
    this.write({ ...record, state: next, sealedSession: null, refreshDeadline: undefined });
    return true;
  }

  // This is destructive to the upstream session. The caller must authenticate
  // the owner and require explicit intent to disconnect/reconnect.
  recoverInterruptedRefresh(owner: string): boolean {
    const record = this.read();
    const next = record && requireReconnect(record.state, owner);
    if (!next) return false;
    this.write({ ...record, state: next, sealedSession: null });
    return true;
  }

  revoke(owner: string): boolean {
    const record = this.read();
    const next = record && revokeGrant(record.state, owner);
    if (!next) return false;
    // One atomic transaction prevents token records being removed while the
    // grant is still active, even if the object restarts during revocation.
    this.ctx.storage.transactionSync(() => {
      this.write({ ...record, state: next, sealedSession: null });
      this.ctx.storage.sql.exec('DELETE FROM issued_tokens');
      this.ctx.storage.sql.exec('DELETE FROM pending_revocations');
    });
    return true;
  }
}
