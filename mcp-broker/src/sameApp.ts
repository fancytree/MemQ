/**
 * Whether two registered clients are the same app, for "connecting again replaces
 * the old connection" (River's decision, docs/mcp/launch-requirements.zh-CN.md).
 *
 * Claude and ChatGPT register a new client each time someone adds the connector, so
 * the client ID alone would leave every earlier connection behind. A name alone is
 * self-declared and proves nothing. What a client cannot claim falsely is where its
 * authorization result is sent: the code only ever reaches its redirect URIs. So
 * two clients are the same app when they are the same client, or when they carry
 * the same name and send results to exactly the same sites.
 */
export type RegisteredClient = { clientId: string; clientName?: string; redirectUris: string[] };

function sites(uris: string[]): string | null {
  const origins = new Set<string>();
  for (const uri of uris) {
    try {
      const url = new URL(uri);
      // Only an origin that belongs to someone. A loopback or custom-scheme
      // redirect is any program on any machine, and proves nothing.
      if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null;
      origins.add(url.origin);
    } catch { return null; }
  }
  return origins.size ? [...origins].sort().join(' ') : null;
}

const named = (name: string | undefined) => (name ?? '').trim().toLowerCase();

export function sameApp(a: RegisteredClient, b: RegisteredClient): boolean {
  if (a.clientId === b.clientId) return true;
  if (!named(a.clientName) || named(a.clientName) !== named(b.clientName)) return false;
  const left = sites(a.redirectUris);
  return left !== null && left === sites(b.redirectUris);
}
