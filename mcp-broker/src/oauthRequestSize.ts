const OAUTH_BODY_LIMIT = 64 * 1024;

/** Bound buffering before any request clones parse an unauthenticated authorization request. */
export async function oauthRequestTooLarge(request: Request): Promise<boolean> {
  if (request.method !== 'POST' || !['/oauth/token', '/oauth/register', '/authorize'].includes(new URL(request.url).pathname)) return false;
  const declared = request.headers.get('content-length');
  if (declared && /^\d+$/.test(declared) && Number(declared) > OAUTH_BODY_LIMIT) return true;
  if (!request.body) return false;
  const reader = request.clone().body!.getReader();
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) return false;
      bytes += part.value.byteLength;
      if (bytes > OAUTH_BODY_LIMIT) {
        // Do not wait for the other branch of the cloned stream to be consumed.
        void reader.cancel().catch(() => {});
        return true;
      }
    }
  } finally { reader.releaseLock(); }
}
