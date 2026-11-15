/**
 * Local-only adapter for workers-oauth-provider 1.2.4. During an authorization
 * code replay it lists this exact token prefix only after matching the code hash
 * and authenticating its client. Deny the verified grant before KV cleanup.
 * Unverified request fields select the candidate prefix, never authorize denial.
 */
export async function replayCleanupBarrier(request: Request, kv: KVNamespace, deny: (grant: string, owner: string) => Promise<boolean>): Promise<KVNamespace> {
  if (new URL(request.url).pathname !== '/oauth/token' || request.method !== 'POST' || (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') return kv;
  let form: FormData;
  try { form = await request.clone().formData(); } catch { return kv; }
  const codes = form.getAll('code');
  if (form.getAll('grant_type').length !== 1 || form.get('grant_type') !== 'authorization_code' || codes.length !== 1 || typeof codes[0] !== 'string' || codes[0].length > 4096) return kv;
  const parts = codes[0].split(':');
  if (parts.length !== 3 || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[1]) || !parts[2]) return kv;
  const [owner, grant] = parts;
  const expectedPrefix = `token:${owner}:${grant}:`;
  let barrier: Promise<void> | undefined;
  return new Proxy(kv, {
    get(target, property) {
      if (property === 'list') return async (options?: { prefix?: string }) => {
        if (options?.prefix === expectedPrefix) {
          barrier ??= (async () => { if (!await deny(grant, owner)) throw new Error('Grant denial unavailable'); })();
          await barrier;
        }
        return target.list(options);
      };
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
