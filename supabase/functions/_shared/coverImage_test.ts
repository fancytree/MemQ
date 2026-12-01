import { cleanSvg, CoverError, fetchCover, pictureFrom, publicImageUrl, sniffImage } from './coverImage.ts';

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const refused = (run: () => unknown, pattern: RegExp, what: string) => {
  try { run(); } catch (error) { assert(error instanceof CoverError && pattern.test(error.message), `${what}: ${error}`); return; }
  throw new Error(`${what} was accepted`);
};
async function refusedAsync(run: () => Promise<unknown>, pattern: RegExp, what: string) {
  try { await run(); } catch (error) { assert(error instanceof CoverError && pattern.test(error.message), `${what}: ${error}`); return; }
  throw new Error(`${what} was accepted`);
}
const noDns = async () => [] as string[];
/** A fetch that answers from a table, and remembers what it was asked. */
function web(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const href = String(input instanceof Request ? input.url : input);
    asked.push(href);
    const page = pages[href];
    if (!page) throw new TypeError('network error');
    return page();
  }) as typeof fetch;
  return { asked, impl };
}

Deno.test('a picture is known by its bytes, not by what it is called', () => {
  assert(sniffImage(PNG) === 'image/png', 'png');
  assert(sniffImage(JPEG) === 'image/jpeg', 'jpeg');
  assert(sniffImage(WEBP) === 'image/webp', 'webp');
  assert(sniffImage(new TextEncoder().encode('GIF89a')) === null, 'gif is not a cover type');
  refused(() => pictureFrom(new TextEncoder().encode('<html><body>hi</body></html>')), /not a PNG, JPEG, WebP or SVG/, 'html');
  refused(() => pictureFrom(new Uint8Array()), /empty/, 'empty');
});

Deno.test('only a public https address is fetched', () => {
  for (const link of [
    'http://cdn.example.com/a.png', 'https://localhost/a.png', 'https://app.localhost/a.png', 'https://127.0.0.1/a.png',
    'https://10.1.2.3/a.png', 'https://172.20.0.1/a.png', 'https://192.168.1.1/a.png', 'https://169.254.169.254/latest',
    'https://100.64.0.1/a.png', 'https://0.0.0.0/a.png', 'https://[::1]/a.png', 'https://cdn.example.com:8443/a.png',
    'https://user:pw@cdn.example.com/a.png', 'https://intranet/a.png', 'https://files.corp/a.png', 'https://db.internal/a.png',
    'https://0x7f.1/a.png', 'file:///etc/passwd', 'not a link',
  ]) refused(() => publicImageUrl(link), /public https|valid address/, link);
  assert(publicImageUrl('https://cdn.example.com/a.png').hostname === 'cdn.example.com', 'a public link is refused');
});

Deno.test('a link is followed only while it stays public, and only so far', async () => {
  const site = web({
    'https://cdn.example.com/a.png': () => new Response(PNG),
    'https://short.example.com/x': () => new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/a.png' } }),
    'https://evil.example.com/x': () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }),
    'https://loop.example.com/x': () => new Response(null, { status: 302, headers: { location: 'https://loop.example.com/x' } }),
    'https://big.example.com/x': () => new Response(new Uint8Array(3 * 1024 * 1024)),
    'https://page.example.com/x': () => new Response('<html></html>', { headers: { 'content-type': 'image/png' } }),
    'https://gone.example.com/x': () => new Response('no', { status: 404 }),
  });
  assert((await fetchCover('https://cdn.example.com/a.png', site.impl, noDns)).type === 'image/png', 'a png link');
  assert((await fetchCover('https://short.example.com/x', site.impl, noDns)).type === 'image/png', 'a redirect to a png');
  await refusedAsync(() => fetchCover('https://evil.example.com/x', site.impl, noDns), /public https/, 'a redirect to a private address');
  assert(!site.asked.some((href) => href.includes('169.254')), 'the private address was fetched');
  await refusedAsync(() => fetchCover('https://loop.example.com/x', site.impl, noDns), /redirects too many/, 'a redirect loop');
  await refusedAsync(() => fetchCover('https://big.example.com/x', site.impl, noDns), /2 MB/, 'an oversized picture');
  await refusedAsync(() => fetchCover('https://page.example.com/x', site.impl, noDns), /not a PNG/, 'a page labelled as a png');
  await refusedAsync(() => fetchCover('https://gone.example.com/x', site.impl, noDns), /answered 404/, 'a missing picture');
  const rebinding = async () => ['10.0.0.5'];
  await refusedAsync(() => fetchCover('https://cdn.example.com/a.png', site.impl, rebinding), /public https/, 'a name that resolves to a private address');
});

Deno.test('an SVG keeps its drawing and loses anything that runs or loads', () => {
  const drawing = cleanSvg(`<?xml version="1.0"?>
    <!-- a cover -->
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100" onload="alert(1)">
      <script>alert(1)</script>
      <defs><linearGradient id="g"><stop offset="0" stop-color="#fde"/><stop offset="1" stop-color="#c9b"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#g)"/>
      <circle cx="50" cy="50" r="20" style="fill: #4b2c78; stroke: url(https://evil.example.com/x); cursor: pointer"/>
      <image href="https://evil.example.com/track.png" width="10" height="10"/>
      <foreignObject><div>hi</div></foreignObject>
      <a href="javascript:alert(1)"><path d="M0 0L10 10"/></a>
      <text x="50" y="90" font-size="8">Tea &amp; cake <tspan>&lt;3</tspan></text>
    </svg>`);
  assert(drawing.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'), drawing);
  for (const gone of ['script', 'onload', 'alert', 'evil.example.com', 'foreignObject', 'image', 'href', 'cursor', 'xlink', '<a', '<!--', '<?xml']) {
    assert(!drawing.includes(gone), `${gone} survived: ${drawing}`);
  }
  for (const kept of ['fill="url(#g)"', 'stop-color="#fde"', 'fill="#4b2c78"', '<circle', 'Tea &amp; cake', '&lt;3']) {
    assert(drawing.includes(kept), `${kept} was lost: ${drawing}`);
  }
});

Deno.test('an SVG that is not a drawing is turned away, with a reason the AI can act on', () => {
  refused(() => cleanSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'), /DOCTYPE/, 'entities');
  refused(() => cleanSvg('<html><svg viewBox="0 0 1 1"/></html>'), /must be an <svg>/, 'not an svg');
  refused(() => cleanSvg('<svg><rect width="1" height="1"/></svg>'), /viewBox/, 'no viewBox');
  refused(() => cleanSvg('<svg viewBox="0 0 1 1"><g><rect width="1" height="1"/></svg>'), /well-formed/, 'unclosed');
  refused(() => cleanSvg('<svg viewBox="0 0 1 1"><g></g></svg>'), /draws nothing/, 'empty');
  refused(() => cleanSvg('<svg viewBox="0 0 1 1"><script>x</script></svg>'), /draws nothing/, 'only a script');
  refused(() => cleanSvg('<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg><svg viewBox="0 0 1 1"/>'), /after its closing tag/, 'two drawings');
  refused(() => cleanSvg(`<svg viewBox="0 0 1 1">${'<rect width="1" height="1"/>'.repeat(5000)}</svg>`), /longer than|too many shapes/, 'too large');
  const entity = cleanSvg('<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="&xxe;"/></svg>');
  assert(!entity.includes('xxe') && entity.includes('<rect width="1" height="1"/>'), `an unknown entity survived: ${entity}`);
});

Deno.test('an SVG sent as a link is cleaned like one written in the call', async () => {
  const site = web({ 'https://cdn.example.com/c.svg': () => new Response('<svg viewBox="0 0 2 2"><script>x()</script><rect width="2" height="2"/></svg>') });
  const picture = await fetchCover('https://cdn.example.com/c.svg', site.impl, noDns);
  const text = new TextDecoder().decode(picture.bytes);
  assert(picture.type === 'image/svg+xml' && !text.includes('script') && text.includes('<rect'), text);
});
