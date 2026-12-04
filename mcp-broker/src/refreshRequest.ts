export type RefreshRequest = { owner: string; grant: string; digest: string };

/** Candidate routing data; it must be matched to the provider-verified exchange. */
export async function refreshRequest(request: Request): Promise<RefreshRequest | null> {
  if (new URL(request.url).pathname !== '/oauth/token' || request.method !== 'POST' || (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') return null;
  try {
    const form = await request.clone().formData();
    const tokens = form.getAll('refresh_token');
    if (form.getAll('grant_type').length !== 1 || form.get('grant_type') !== 'refresh_token' || tokens.length !== 1 || typeof tokens[0] !== 'string' || tokens[0].length > 4096) return null;
    const parts = tokens[0].split(':');
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[1]) || !parts[2]) return null;
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tokens[0])));
    return { owner: parts[0], grant: parts[1], digest: Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') };
  } catch { return null; }
}
