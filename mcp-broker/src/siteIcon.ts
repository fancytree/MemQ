import { memqIcon } from './memqViews.js';

/**
 * MemQ's icon as the broker's own website icon.
 *
 * Claude lists a custom connector under the website icon of the connector
 * address, not the icon the server declares in its `serverInfo` (that one is
 * used over a view in the side panel or full screen). With nothing here a
 * connector on this domain is listed with a letter, or with whatever icon the
 * parent domain has. So the broker answers the places a favicon is looked for,
 * and its front page says where its icon is.
 */
const PNG = memqIcon.slice(memqIcon.indexOf(',') + 1);
const ICON_PATHS = new Set(['/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']);
const FRONT = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>MemQ</title>'
  + '<link rel="icon" type="image/png" sizes="128x128" href="/favicon.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'
  + '</head><body></body></html>';

export function siteIconResponse(method: string, path: string): Response | null {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (ICON_PATHS.has(path)) {
    const bytes = Uint8Array.from(atob(PNG), (char) => char.charCodeAt(0));
    return new Response(method === 'HEAD' ? null : bytes, {
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length), 'Cache-Control': 'public, max-age=86400' },
    });
  }
  if (path === '/') {
    return new Response(method === 'HEAD' ? null : FRONT, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  }
  return null;
}
