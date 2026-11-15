import { env } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';

async function read(stub) {
  return runInDurableObject(stub, (_instance, state) => {
    const row = state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one();
    return JSON.parse(row.value);
  });
}

describe('pending authorization alarm', () => {
  it('withholds issued tokens if revocation wins while their cleanup alarm is being scheduled', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'old-envelope', 'client', false, true)).toBe(true);
    const now = Date.now();
    const tokens = [
      { kind: 'access', digest: 'a'.repeat(64), expires: now + 60_000, retained: now + 61_000 },
      { kind: 'refresh', digest: 'b'.repeat(64), expires: now + 60_000, retained: now + 61_000 },
    ];
    const outcome = await runInDurableObject(stub, async (instance, state) => {
      let release;
      let started;
      const blocked = new Promise(resolve => { release = resolve; });
      const entered = new Promise(resolve => { started = resolve; });
      const spy = vi.spyOn(state.storage, 'setAlarm').mockImplementation(async () => { started(); await blocked; });
      try {
        const registration = instance.registerIssuedTokens('alice', tokens);
        await entered;
        expect(instance.revoke('alice')).toBe(true);
        release();
        return await registration;
      } finally { spy.mockRestore(); }
    });
    expect(outcome).toBe(false);
    expect((await read(stub)).state.status).toBe('revoked');
  });
  it('does not release a session when revocation wins while the refresh alarm is being scheduled', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'old-envelope', 'client', false)).toBe(true);
    const outcome = await runInDurableObject(stub, async (instance, state) => {
      let release;
      let started;
      const blocked = new Promise(resolve => { release = resolve; });
      const entered = new Promise(resolve => { started = resolve; });
      const spy = vi.spyOn(state.storage, 'setAlarm').mockImplementation(async () => { started(); await blocked; });
      try {
        const refresh = instance.startRefresh('alice', 'op');
        await entered;
        expect(instance.revoke('alice')).toBe(true);
        release();
        return await refresh;
      } finally { spy.mockRestore(); }
    });
    expect(outcome).toBeNull();
    expect((await read(stub)).state.status).toBe('revoked');
    expect((await read(stub)).sealedSession).toBeNull();
  });
  it('clears an interrupted refresh at its alarm and retains the grant cleanup alarm', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    const now = Date.now();
    expect(await stub.initialize('alice', 'old-envelope', 'client', true, true)).toBe(true);
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    expect(await stub.registerIssuedTokens('alice', [
      { kind: 'access', digest: 'a'.repeat(64), expires: now + 300_000, retained: now + 301_000 },
      { kind: 'refresh', digest: 'b'.repeat(64), expires: now + 300_000, retained: now + 301_000 },
    ])).toBe(true);
    expect(await stub.startBoundRefresh('alice', 'client', 'op', 'b'.repeat(64))).toBe('old-envelope');
    await runInDurableObject(stub, (_instance, state) => {
      const record = JSON.parse(state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one().value);
      record.refreshDeadline = Date.now() - 1;
      state.storage.sql.exec('UPDATE grant_state SET value = ? WHERE id = 1', JSON.stringify(record));
    });
    await evictDurableObject(stub);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const record = await read(stub);
    expect(record.state.status).toBe('reconnect');
    expect(record.sealedSession).toBeNull();
    expect(await runInDurableObject(stub, (_instance, state) => state.storage.getAlarm())).not.toBeNull();
    expect(await stub.completeBoundRefresh('alice', 'op', 'late-envelope')).toBe(false);
  });
  it('fails closed if the refresh timeout alarm cannot be scheduled', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'old-envelope', 'client', false)).toBe(true);
    const result = await runInDurableObject(stub, async (instance, state) => {
      const spy = vi.spyOn(state.storage, 'setAlarm').mockRejectedValueOnce(new Error('synthetic failure'));
      try { return await instance.startRefresh('alice', 'op'); }
      finally { spy.mockRestore(); }
    });
    expect(result).toBeNull();
    expect((await read(stub)).state.status).toBe('reconnect');
    expect((await read(stub)).sealedSession).toBeNull();
  });
  it('requires reconnect after a refresh or issuance times out, rejecting late results', async () => {
    for (const boundary of ['refreshing', 'issuing']) {
      const stub = env.GRANTS.getByName(crypto.randomUUID());
      const now = Date.now();
      const token = (kind, digest) => ({ kind, digest, expires: now + 60_000, retained: now + 61_000 });
      expect(await stub.initialize('alice', 'old-envelope', 'client', true, true)).toBe(true);
      expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
      expect(await stub.registerIssuedTokens('alice', [token('access', 'a'.repeat(64)), token('refresh', 'b'.repeat(64))])).toBe(true);
      expect(await stub.startBoundRefresh('alice', 'client', 'op', 'b'.repeat(64))).toBe('old-envelope');
      if (boundary === 'issuing') expect(await stub.completeBoundRefresh('alice', 'op', 'new-envelope')).toBe(true);
      await runInDurableObject(stub, (_instance, state) => {
        const record = JSON.parse(state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one().value);
        record.refreshDeadline = Date.now() - 1;
        state.storage.sql.exec('UPDATE grant_state SET value = ? WHERE id = 1', JSON.stringify(record));
      });
      await evictDurableObject(stub);
      if (boundary === 'refreshing') expect(await stub.completeBoundRefresh('alice', 'op', 'late-envelope')).toBe(false);
      else expect(await stub.registerIssuedTokens('alice', [token('access', 'c'.repeat(64)), token('refresh', 'd'.repeat(64))])).toBe(false);
      expect(await stub.listingState('alice')).toBe('reconnect');
      expect(await stub.allows('alice')).toBe(false);
      expect((await read(stub)).sealedSession).toBeNull();
    }
  });
  it('cannot revive a bound grant revoked during refresh or token issuance, including after eviction', async () => {
    for (const boundary of ['refreshing', 'issuing']) {
      const stub = env.GRANTS.getByName(crypto.randomUUID());
      const now = Date.now();
      const token = (kind, digest) => ({ kind, digest, expires: now + 60_000, retained: now + 61_000 });
      expect(await stub.initialize('alice', 'old-envelope', 'client', true, true)).toBe(true);
      expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
      expect(await stub.registerIssuedTokens('alice', [token('access', 'a'.repeat(64)), token('refresh', 'b'.repeat(64))])).toBe(true);
      expect(await stub.startBoundRefresh('alice', 'client', 'op', 'b'.repeat(64))).toBe('old-envelope');
      if (boundary === 'issuing') expect(await stub.completeBoundRefresh('alice', 'op', 'new-envelope')).toBe(true);
      expect(await stub.revoke('alice')).toBe(true);
      await evictDurableObject(stub);
      expect(await stub.completeBoundRefresh('alice', 'op', 'late-envelope')).toBe(false);
      expect(await stub.registerIssuedTokens('alice', [token('access', 'c'.repeat(64)), token('refresh', 'd'.repeat(64))])).toBe(false);
      expect(await stub.startBoundRefresh('alice', 'client', 'again', 'b'.repeat(64))).toBeNull();
      expect(await stub.allows('alice')).toBe(false);
      expect((await read(stub)).sealedSession).toBeNull();
    }
  });
  it('permits only the current bound refresh token and stays closed until issuance commits', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    const now = Date.now();
    const token = (kind, digest) => ({ kind, digest, expires: now + 60_000, retained: now + 61_000 });
    expect(await stub.initialize('alice', 'old-envelope', 'client', true, true)).toBe(true);
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    expect(await stub.registerIssuedTokens('alice', [token('access', 'a'.repeat(64)), token('refresh', 'b'.repeat(64))])).toBe(true);
    expect(await stub.startBoundRefresh('alice', 'wrong-client', 'x', 'b'.repeat(64))).toBeNull();
    expect(await stub.startBoundRefresh('alice', 'client', 'x', 'c'.repeat(64))).toBeNull();
    expect(await stub.startBoundRefresh('alice', 'client', 'x', 'b'.repeat(64))).toBe('old-envelope');
    expect(await stub.startBoundRefresh('alice', 'client', 'y', 'b'.repeat(64))).toBeNull();
    expect(await stub.completeBoundRefresh('alice', 'x', 'new-envelope')).toBe(true);
    expect(await stub.allows('alice')).toBe(false);
    expect(await stub.listingState('alice')).toBe('reconnect');
    expect(await stub.startBoundRefresh('alice', 'client', 'y', 'b'.repeat(64))).toBeNull();
    expect(await stub.registerIssuedTokens('alice', [token('access', 'd'.repeat(64)), token('refresh', 'e'.repeat(64))])).toBe(true);
    expect(await stub.allows('alice')).toBe(true);
    expect(await stub.startBoundRefresh('alice', 'client', 'z', 'b'.repeat(64))).toBeNull();
    expect(await stub.startBoundRefresh('alice', 'client', 'z', 'e'.repeat(64))).toBe('new-envelope');
  });
  it('reports listing state without hiding a live pending or reconnectable grant', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.listingState('alice')).toBe('unknown');
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    expect(await stub.listingState('alice')).toBe('pending');
    expect(await stub.listingState('bob')).toBe('unknown');
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    expect(await stub.listingState('alice')).toBe('active');
    expect(await stub.startRefresh('alice', 'operation')).toBeTruthy();
    expect(await stub.listingState('alice')).toBe('refreshing');
    expect(await stub.failRefresh('alice', 'operation')).toBe(true);
    expect(await stub.listingState('alice')).toBe('reconnect');
    expect(await stub.revoke('alice')).toBe(true);
    expect(await stub.listingState('alice')).toBe('revoked');
  });
  it('clears an expired session after object eviction', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    await runInDurableObject(stub, (_instance, state) => {
      const record = JSON.parse(state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one().value);
      record.pendingExpiresAt = Date.now() - 1;
      state.storage.sql.exec('UPDATE grant_state SET value = ? WHERE id = 1', JSON.stringify(record));
    });
    await evictDurableObject(stub);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const record = await read(stub);
    expect(record.state.status).toBe('revoked');
    expect(record.sealedSession).toBeNull();
    expect(await stub.claimAuthorization('alice', 'client')).toBe(false);
  });

  it('reschedules an early alarm and does not clear an active session', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await runInDurableObject(stub, (_instance, state) => state.storage.getAlarm())).not.toBeNull();
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const record = await read(stub);
    expect(record.state.status).toBe('active');
    expect(record.sealedSession).toBe('synthetic-envelope');
  });

  it('clears the session if scheduling the alarm fails', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    const result = await runInDurableObject(stub, async (instance, state) => {
      const spy = vi.spyOn(state.storage, 'setAlarm').mockRejectedValueOnce(new Error('synthetic failure'));
      try { return await instance.initialize('alice', 'synthetic-envelope', 'client', true); }
      finally { spy.mockRestore(); }
    });
    expect(result).toBe(false);
    const record = await read(stub);
    expect(record.state.status).toBe('revoked');
    expect(record.sealedSession).toBeNull();
  });

  it('clears expired active sessions and token hashes after eviction', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    const now = Date.now();
    expect(await stub.registerIssuedTokens('alice', [{ kind: 'access', digest: 'a'.repeat(64), expires: now + 30000, retained: now + 60000 }])).toBe(true);
    await runInDurableObject(stub, (_instance, state) => {
      const record = JSON.parse(state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one().value);
      record.grantCleanupAt = Date.now() - 1;
      state.storage.sql.exec('UPDATE grant_state SET value = ? WHERE id = 1', JSON.stringify(record));
      state.storage.sql.exec('UPDATE issued_tokens SET expires = ?, retained = ?', Date.now() - 2, Date.now() - 1);
    });
    await evictDurableObject(stub);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const record = await read(stub);
    expect(record.state.status).toBe('revoked');
    expect(record.sealedSession).toBeNull();
    expect(await runInDurableObject(stub, (_instance, state) => state.storage.sql.exec('SELECT count(*) AS n FROM issued_tokens').one().n)).toBe(0);
  });

  it('revokes the session if active-grant cleanup cannot be scheduled', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    const result = await runInDurableObject(stub, async (instance, state) => {
      const spy = vi.spyOn(state.storage, 'setAlarm').mockRejectedValueOnce(new Error('synthetic failure'));
      const now = Date.now();
      try { return await instance.registerIssuedTokens('alice', [{ kind: 'access', digest: 'a'.repeat(64), expires: now + 30000, retained: now + 60000 }]); }
      finally { spy.mockRestore(); }
    });
    expect(result).toBe(false);
    expect((await read(stub)).sealedSession).toBeNull();
    expect((await read(stub)).state.status).toBe('revoked');
  });

  it('atomically clears credentials and token records on explicit disconnect', async () => {
    const stub = env.GRANTS.getByName(crypto.randomUUID());
    expect(await stub.initialize('alice', 'synthetic-envelope', 'client', true)).toBe(true);
    expect(await stub.claimAuthorization('alice', 'client')).toBe(true);
    const now = Date.now();
    expect(await stub.registerIssuedTokens('alice', [{ kind: 'access', digest: 'a'.repeat(64), expires: now + 30000, retained: now + 60000 }])).toBe(true);
    expect(await stub.prepareRevocation('alice', 'b'.repeat(64), 'client')).toBe(true);
    expect(await stub.revoke('alice')).toBe(true);
    const snapshot = await runInDurableObject(stub, (_instance, state) => ({
      record: JSON.parse(state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one().value),
      tokens: state.storage.sql.exec('SELECT count(*) AS n FROM issued_tokens').one().n,
      pending: state.storage.sql.exec('SELECT count(*) AS n FROM pending_revocations').one().n,
    }));
    expect(snapshot.record.state.status).toBe('revoked');
    expect(snapshot.record.sealedSession).toBeNull();
    expect(snapshot.tokens).toBe(0); expect(snapshot.pending).toBe(0);
    expect(await stub.revoke('alice')).toBe(true);
    expect(await stub.initialize('alice', 'another-envelope', 'client', true)).toBe(false);
  });
});
