/**
 * Local-only adapter for pinned provider 1.2.4. Its exact replay response is
 * produced only after validating the client and matching the authorization-code
 * hash. Request fields are used for routing only after that verified response.
 */
export async function coordinateCodeReplay(request: Request, response: Response, deny: (grant: string, owner: string) => Promise<boolean>): Promise<Response> {
  const unavailable = () => Response.json({ error: 'temporarily_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  if (new URL(request.url).pathname !== '/oauth/token' || request.method !== 'POST' || response.status !== 400) return response;
  try {
    const payload = await response.clone().json() as { error?: unknown; error_description?: unknown };
    if (payload.error !== 'invalid_grant' || payload.error_description !== 'Authorization code already used') return response;
    const form = await request.clone().formData();
    const codes = form.getAll('code');
    if (form.get('grant_type') !== 'authorization_code' || codes.length !== 1 || typeof codes[0] !== 'string' || codes[0].length > 4096) return unavailable();
    const parts = codes[0].split(':');
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{1,128}$/.test(parts[1]) || !parts[2]) return unavailable();
    return await deny(parts[1], parts[0]) ? response : unavailable();
  } catch { return unavailable(); }
}
