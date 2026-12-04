/**
 * Turning whatever picture someone's AI made into a lesson cover MemQ can keep.
 *
 * The AI may have made it three ways, depending on what it can do: generated it
 * (ChatGPT hands it over as a file), had another of its tools make it (a link),
 * or drawn it as SVG. All three end the same way: bytes MemQ has checked itself,
 * of a type it decided from the bytes rather than from what it was told, stored
 * in MemQ's own bucket so the cover outlives the link it came from.
 *
 * No transport and no database here, so the MCP tools and their tests share it,
 * and the broker gets a copy (mcp-broker/scripts/sync-tools.mjs).
 */

/** Big enough for a detailed square picture, small enough to draw at 72 points. */
export const COVER_MAX_BYTES = 2 * 1024 * 1024;
export const SVG_MAX_CHARS = 100_000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

export type CoverType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml';
export type CoverPicture = { bytes: Uint8Array; type: CoverType };
export const COVER_EXTENSION: Record<CoverType, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg',
};

/** Said to the AI, which can act on it: make another picture or send it another way. */
export class CoverError extends Error {}

// ---- What the bytes are ------------------------------------------------------

/** From the first bytes, the only part of a response that cannot be mislabelled. */
export function sniffImage(bytes: Uint8Array): Exclude<CoverType, 'image/svg+xml'> | null {
  const at = (offset: number, ...values: number[]) => values.every((value, i) => bytes[offset + i] === value);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

// ---- Where a picture may be fetched from -------------------------------------

/** IPv4 ranges that are not somewhere on the public internet. */
function privateIPv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}
const isIPv4 = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host);

/**
 * A link MemQ's server may follow: https, on the default port, to a named host
 * that is not local or internal. The server fetching it sits beside things a
 * stranger's link must not reach, so anything that is not plainly a public web
 * address is refused rather than tried.
 */
export function publicImageUrl(text: string): URL {
  let url: URL;
  try { url = new URL(text); } catch { throw new CoverError('The image link is not a valid address.'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const refuse = () => { throw new CoverError('The image link must be a public https address.'); };
  if (url.protocol !== 'https:' || url.username || url.password || url.port) refuse();
  if (!host || host.startsWith('[') || host.includes(':')) refuse(); // IPv6 literals
  if (isIPv4(host) ? privateIPv4(host) : !host.includes('.')) refuse();
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host)) refuse();
  return url;
}

/** Where a name resolves, where the runtime can say. A Worker cannot, and its
 *  fetches cannot reach a private network anyway; the edge runtime can. */
type Resolve = (host: string) => Promise<string[]>;
export const resolveWithDeno: Resolve | undefined = (() => {
  const deno = (globalThis as { Deno?: { resolveDns?: (host: string, type: 'A') => Promise<string[]> } }).Deno;
  return deno?.resolveDns ? (host: string) => deno.resolveDns!(host, 'A') : undefined;
})();

async function readCapped(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > COVER_MAX_BYTES) throw new CoverError('The image is larger than 2 MB.');
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > COVER_MAX_BYTES) { await reader.cancel().catch(() => {}); throw new CoverError('The image is larger than 2 MB.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

/**
 * The picture at a link. Each redirect is checked like the link itself, since a
 * public address can send the fetch on to a private one.
 */
export async function fetchCover(link: string, fetchImpl: typeof fetch = fetch, resolve: Resolve | undefined = resolveWithDeno): Promise<CoverPicture> {
  let url = publicImageUrl(link);
  for (let hop = 0; ; hop++) {
    if (resolve && !isIPv4(url.hostname)) {
      const addresses = await resolve(url.hostname).catch(() => [] as string[]);
      if (addresses.some(privateIPv4)) throw new CoverError('The image link must be a public https address.');
    }
    let response: Response;
    try {
      response = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'image/png, image/jpeg, image/webp, image/svg+xml' } });
    } catch { throw new CoverError('The image could not be downloaded from that link.'); }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!next || hop >= MAX_REDIRECTS) throw new CoverError('The image link redirects too many times.');
      url = publicImageUrl(new URL(next, url).href);
      continue;
    }
    if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new CoverError(`The image link answered ${response.status}.`); }
    const bytes = await readCapped(response);
    return pictureFrom(bytes);
  }
}

/** Bytes from anywhere: a picture MemQ recognises, or an SVG it can clean. */
export function pictureFrom(bytes: Uint8Array): CoverPicture {
  if (!bytes.length) throw new CoverError('The image is empty.');
  if (bytes.length > COVER_MAX_BYTES) throw new CoverError('The image is larger than 2 MB.');
  const type = sniffImage(bytes);
  if (type) return { bytes, type };
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 512)).trimStart().toLowerCase();
  if (text.startsWith('<svg') || text.startsWith('<?xml') || text.startsWith('﻿<')) {
    return svgPicture(new TextDecoder().decode(bytes));
  }
  throw new CoverError('That is not a PNG, JPEG, WebP or SVG image.');
}

// ---- SVG ----------------------------------------------------------------------

/**
 * Only what draws shapes, colour and a little text. Everything that runs code,
 * loads something from elsewhere or embeds other documents is absent, so it is
 * dropped with whatever it contains. A drawing is rebuilt from what was kept
 * rather than passed through, so nothing the reader did not understand survives.
 */
const SVG_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'text', 'tspan', 'title', 'desc',
]);
const SVG_ATTRIBUTES = new Set([
  'id', 'viewBox', 'width', 'height', 'preserveAspectRatio', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'd', 'points', 'transform', 'offset',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity',
  'stop-color', 'stop-opacity', 'clip-path', 'clip-rule', 'clipPathUnits', 'gradientUnits',
  'gradientTransform', 'spreadMethod', 'font-size', 'font-weight', 'font-family', 'font-style',
  'text-anchor', 'dominant-baseline', 'letter-spacing', 'dx', 'dy', 'visibility', 'display',
]);
/** The one kind of url() a drawing needs: to its own gradient or clip by id. */
const UNSAFE_VALUE = /javascript:|data:|expression\(|@import|url\((?!\s*['"]?#[\w.-]+['"]?\s*\))/i;
const ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d{1,6}|#x[0-9a-f]{1,6});)/i;

const escapeText = (text: string) => text.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d{1,6}|#x[0-9a-f]{1,6});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeValue = (text: string) => escapeText(text).replace(/"/g, '&quot;');

/** Attributes, and declarations from a style="" turned into the same attributes. */
function keptAttributes(source: string): Array<[string, string]> {
  const kept = new Map<string, string>();
  const pattern = /([:\w.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1];
    const value = (match[3] ?? match[4] ?? '').trim();
    if (name === 'style') {
      for (const declaration of value.split(';')) {
        const [property, ...rest] = declaration.split(':');
        const key = property?.trim();
        const val = rest.join(':').trim();
        if (key && val && SVG_ATTRIBUTES.has(key) && !UNSAFE_VALUE.test(val) && !ENTITY.test(val)) kept.set(key, val);
      }
    } else if (SVG_ATTRIBUTES.has(name) && !UNSAFE_VALUE.test(value) && !ENTITY.test(value)) kept.set(name, value);
  }
  return [...kept];
}

/** An SVG the AI wrote, as a drawing MemQ will keep. */
export function cleanSvg(source: string): string {
  if (source.length > SVG_MAX_CHARS) throw new CoverError('The SVG is longer than 100,000 characters. Draw it more simply.');
  let text = source.replace(/^﻿/, '').trim();
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new CoverError('The SVG must not declare a DOCTYPE or entities.');
  text = text.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');

  const out: string[] = [];
  const open: string[] = [];
  let skipping = 0; // depth inside an element that is dropped with its contents
  let elements = 0;
  let sawRoot = false;
  let rootClosed = false;
  const token = /<\s*(\/)?\s*([A-Za-z][\w:.-]*)((?:\s+[:\w.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?\s*>|([^<]+)|(<)/g;
  for (const match of text.matchAll(token)) {
    const [, closing, rawName, attributes, selfClosing, words, stray] = match;
    if (stray) throw new CoverError('The SVG is not well-formed.');
    if (words !== undefined) {
      if (!words.trim() || skipping) continue;
      if (rootClosed) throw new CoverError('The SVG has content after its closing tag.');
      const parent = open[open.length - 1];
      if (parent === 'text' || parent === 'tspan' || parent === 'title' || parent === 'desc') out.push(escapeText(words));
      continue;
    }
    const name = rawName.replace(/^svg:/, '');
    if (closing) {
      if (open[open.length - 1] !== name) throw new CoverError('The SVG is not well-formed.');
      open.pop();
      if (skipping) { skipping--; continue; }
      out.push(`</${name}>`);
      if (!open.length) rootClosed = true;
      continue;
    }
    if (rootClosed) throw new CoverError('The SVG has content after its closing tag.');
    if (!sawRoot && name !== 'svg') throw new CoverError('The image must be an <svg> drawing.');
    sawRoot = true;
    if (++elements > 4000) throw new CoverError('The SVG has too many shapes. Draw it more simply.');
    const dropped = skipping > 0 || !SVG_ELEMENTS.has(name);
    if (!selfClosing) open.push(name);
    if (dropped) { if (!selfClosing) skipping++; continue; }
    const kept = keptAttributes(attributes ?? '');
    if (name === 'svg' && open.length <= 1) {
      if (!kept.some(([key]) => key === 'viewBox') && !(kept.some(([key]) => key === 'width') && kept.some(([key]) => key === 'height'))) {
        throw new CoverError('The SVG needs a viewBox, so it can be drawn at any size.');
      }
      kept.unshift(['xmlns', 'http://www.w3.org/2000/svg']);
    }
    out.push(`<${name}${kept.map(([key, value]) => ` ${key}="${escapeValue(value)}"`).join('')}${selfClosing ? '/>' : '>'}`);
    if (selfClosing && name === 'svg' && open.length === 0) rootClosed = true;
  }
  if (!sawRoot) throw new CoverError('The image must be an <svg> drawing.');
  if (open.length) throw new CoverError('The SVG is not well-formed.');
  const drawing = out.join('');
  if (!/<(path|rect|circle|ellipse|line|polyline|polygon|text)\b/.test(drawing)) throw new CoverError('The SVG draws nothing.');
  return drawing;
}

export function svgPicture(source: string): CoverPicture {
  return { bytes: new TextEncoder().encode(cleanSvg(source)), type: 'image/svg+xml' };
}
