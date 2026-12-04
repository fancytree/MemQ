import { env } from 'cloudflare:workers';
import { evictDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('per-user connection index prototype', () => {
  it('persists idempotent registrations, tombstones and owner isolation across eviction', async () => {
    const stub = env.CONNECTION_INDEX.getByName(crypto.randomUUID());
    expect(await stub.register('alice', 'grant-1', 'client-a', 42)).toBe(true);
    expect(await Promise.all(Array.from({ length: 10 }, () => stub.register('alice', 'grant-1', 'client-a', 42)))).toEqual(Array(10).fill(true));
    expect(await stub.register('alice', 'grant-1', 'other-client', 42)).toBe(false);
    expect(await stub.register('bob', 'grant-2', 'client-b', 42)).toBe(false);
    expect(await stub.list('bob')).toBeNull();
    expect(await stub.revoke('bob', 'grant-1')).toBe(false);
    expect(await stub.revoke('alice', 'grant-1')).toBe(true);
    await evictDurableObject(stub);
    expect(await stub.list('alice')).toEqual({ items: [], nextCursor: null });
    expect(await stub.register('alice', 'grant-1', 'client-a', 42)).toBe(false);
    expect(await stub.revoke('alice', 'grant-1')).toBe(true);
  });

  it('returns stable keyset pages and never returns a revoked grant', async () => {
    const stub = env.CONNECTION_INDEX.getByName(crypto.randomUUID());
    for (const id of ['grant-c', 'grant-a', 'grant-b']) expect(await stub.register('alice', id, 'client', 1)).toBe(true);
    const first = await stub.list('alice', '', 1);
    expect(first.items.map((item) => item.id)).toEqual(['grant-a']);
    expect(first.nextCursor).toBe('grant-a');
    expect(await stub.revoke('alice', 'grant-b')).toBe(true);
    const second = await stub.list('alice', first.nextCursor, 1);
    expect(second.items.map((item) => item.id)).toEqual(['grant-c']);
    expect(second.nextCursor).toBeNull();
    expect(await stub.list('alice', 'invalid cursor!', 1)).toBeNull();
    expect(await stub.list('alice', '', 101)).toBeNull();
  });
});
