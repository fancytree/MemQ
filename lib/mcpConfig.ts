/** Only show connection flows when both usable endpoints are configured. */
export function mcpEndpoint(value: string | undefined, development: boolean): string | undefined {
  const trimmed = value?.trim().replace(/\/$/, '');
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    const local = development && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) return undefined;
    return trimmed;
  } catch { return undefined; }
}

export function mcpFeatureAvailable(enabled: string | undefined, broker: string | undefined, server: string | undefined): boolean {
  return enabled === 'true' && !!broker && !!server;
}
