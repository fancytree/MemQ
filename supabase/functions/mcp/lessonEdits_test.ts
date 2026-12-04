import { createMcpHandler } from 'npm:@modelcontextprotocol/server@^2.0.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { createMemqServer, viewUri, type MemqViews } from './tools.ts';
import { allowance, allowanceTable, type Allowance } from './fakeAllowance.ts';

// Changing lessons' names, descriptions, deadlines and covers: draft_lesson_edits shows the
// change, update_lessons saves what the person ticked.

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

const coffee = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
const origins = '7d1c1c1e-1111-4222-8333-944444444444';
const theirs = '0b1c2d3e-4f50-4a61-8b72-9c83d4e5f607';
const oldPicture = '11111111-2222-4333-8444-555555555555.png';
const COVER_SVG = '<svg viewBox="0 0 10 10"><script>x()</script><circle cx="5" cy="5" r="4" fill="#c9b"/></svg>';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

type Lesson = { id: string; user_id: string; name: string; description: string | null; learning_mode: string; deadline?: string | null; cover_style: string | null };
type File = { path: string; type: string; bytes: Uint8Array; made: number };

/** user-a has two lessons, one with a picture cover; someone else has a third. */
function backend(saves: Allowance = allowance()) {
  const lessons: Lesson[] = [
    { id: coffee, user_id: 'user-a', name: 'Coffee brewing methods', description: null, learning_mode: 'knowledge', cover_style: `v2:image:user-a/${coffee}/${oldPicture}` },
    { id: origins, user_id: 'user-a', name: 'Coffee origins', description: 'Where beans grow.', learning_mode: 'knowledge', deadline: '2026-12-20T00:00:00+01:00', cover_style: 'v1:peach:leaf' },
    { id: theirs, user_id: 'user-b', name: 'Not yours', description: null, learning_mode: 'knowledge', cover_style: null },
  ];
  const files: File[] = [{ path: `user-a/${coffee}/${oldPicture}`, type: 'image/png', bytes: PNG, made: Date.now() - 1000 }];
  const removed: string[] = [];
  const updates: Array<Record<string, unknown>> = [];
  const client = {
    storage: {
      from(bucket: string) {
        assert(bucket === 'lesson-covers', `unexpected bucket ${bucket}`);
        return {
          async upload(path: string, bytes: Uint8Array, options: { contentType: string }) { files.push({ path, type: options.contentType, bytes, made: Date.now() }); return { data: { path }, error: null }; },
          async remove(paths: string[]) {
            removed.push(...paths);
            for (const path of paths) { const at = files.findIndex((file) => file.path === path); if (at >= 0) files.splice(at, 1); }
            return { data: [], error: null };
          },
          async list(folder: string, options: { search?: string } = {}) {
            const inside = files.filter((file) => file.path.startsWith(`${folder}/`)).map((file) => ({ name: file.path.slice(folder.length + 1), created_at: new Date(file.made).toISOString() }));
            return { data: options.search ? inside.filter((file) => file.name.includes(options.search as string)) : inside, error: null };
          },
          async createSignedUrls(paths: string[]) {
            return { data: paths.map((path) => ({ path, signedUrl: `https://storage.example.test/sign/${path}?token=t`, error: null })), error: null };
          },
        };
      },
    },
    from(table: string) {
      if (table === 'profiles' || table === 'ai_usage') return allowanceTable(table, saves);
      assert(table === 'lessons', `unexpected table ${table}`);
      const filters: Record<string, unknown> = {};
      let within: string[] | null = null;
      let change: Record<string, unknown> | null = null;
      const rows = () => lessons.filter((row) => Object.entries(filters).every(([key, value]) => row[key as keyof Lesson] === value) && (!within || within.includes(row.id)));
      const q = {
        select() { return q; },
        eq(key: string, value: unknown) { filters[key] = value; return q; },
        in(_key: string, values: string[]) { within = values; return q; },
        update(value: Record<string, unknown>) { change = value; return q; },
        maybeSingle() {
          const row = rows()[0] ?? null;
          if (row && change) { Object.assign(row, change); updates.push({ id: row.id, ...change }); }
          return Promise.resolve({ data: row ? { ...row } : null, error: null });
        },
        then(resolve: (value: { data: unknown; error: null }) => void) { resolve({ data: rows().map((row) => ({ ...row })), error: null }); },
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, lessons, files, removed, updates, saves };
}

async function send(client: SupabaseClient, method: string, params: unknown, views?: MemqViews, pictureOrigin?: string) {
  const handler = createMcpHandler(() => createMemqServer(client, 'user-a', views, { pictureOrigin }));
  const response = await handler.fetch(new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  const text = await response.text();
  const json = text.trimStart().startsWith('{') ? text : (text.split('\n').find((line) => line.startsWith('data: ')) ?? '').slice(6);
  return JSON.parse(json) as { result?: Record<string, unknown>; error?: { message: string } };
}
type Result = { content: Array<{ text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean };
const call = async (client: SupabaseClient, name: string, args: unknown) => (await send(client, 'tools/call', { name, arguments: args })).result as Result;
const said = (result: Result) => JSON.parse(result.content[0].text);

Deno.test('a draft shows what changes, puts a drawn cover in the owner’s folder, and changes no lesson', async () => {
  const fake = backend();
  const result = await call(fake.client, 'draft_lesson_edits', { lessons: [
    { lesson_id: coffee, name: 'Brewing coffee at home', cover_svg: COVER_SVG },
    { lesson_id: origins, description: 'Where beans grow.', cover_style: 'v1:mint:leaf' },
  ] });
  assert(!result.isError, result.content[0].text);
  const drawn = fake.files.find((file) => file.path !== `user-a/${coffee}/${oldPicture}`);
  assert(drawn && new RegExp(`^user-a/${coffee}/[0-9a-f-]{36}\\.svg$`).test(drawn.path) && drawn.type === 'image/svg+xml', JSON.stringify(fake.files.map((file) => file.path)));
  assert(!new TextDecoder().decode(drawn.bytes).includes('script'), 'the SVG was stored uncleaned');
  assert(fake.updates.length === 0 && fake.lessons[0].cover_style?.endsWith(oldPicture), 'a draft changed a lesson');
  const view = result.structuredContent as { lessons: Array<{ id: string; changes: Record<string, unknown>; cover_url: string | null; picture_url: string | null }> };
  const [first, second] = view.lessons;
  const name = drawn.path.split('/').pop();
  assert(first.changes.name === 'Brewing coffee at home' && first.changes.cover_picture === name, JSON.stringify(first));
  assert(first.picture_url?.includes(drawn.path) && first.cover_url?.includes(oldPicture), 'the view was not given links to the pictures');
  // The description is what it already was, so only the cover changes.
  assert(JSON.stringify(second.changes) === '{"cover_style":"v1:mint:leaf"}', JSON.stringify(second.changes));
  // A conversation with no view can save the same changes: the model is given them.
  const model = said(result);
  assert(model.saved === false && model.lessons[0].changes.cover_picture === name && !JSON.stringify(model).includes('storage.example.test'), JSON.stringify(model));
});

Deno.test('a picture that cannot be used shows nothing, and what was stored for the draft is cleared', async () => {
  const fake = backend();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => String(input).startsWith('https://files.example.test/') ? new Response(PNG) : new Response('no', { status: 404 })) as typeof fetch;
  try {
    const result = await call(fake.client, 'draft_lesson_edits', {
      files: [{ download_url: 'https://files.example.test/cover-1', file_id: 'file_1', mime_type: 'image/png' }],
      lessons: [{ lesson_id: coffee, cover_file: 0 }, { lesson_id: origins, cover_image_url: 'http://169.254.169.254/latest' }],
    });
    assert(result.isError && /Coffee origins: The image link must be a public https address/.test(result.content[0].text), result.content[0].text);
    const stored = fake.files.filter((file) => file.path.endsWith('.png') && !file.path.endsWith(oldPicture));
    assert(stored.length === 0 && fake.removed.some((path) => path.startsWith(`user-a/${coffee}/`)), 'the picture stored for the draft was left behind');
  } finally { globalThis.fetch = realFetch; }
});

Deno.test('a draft takes only the person’s own lessons, one cover each, and says when nothing changes', async () => {
  const fake = backend();
  const foreign = await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: theirs, name: 'Mine now' }] });
  assert(foreign.isError && foreign.content[0].text.includes('not found or not accessible'), foreign.content[0].text);
  const two = await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: coffee, cover_style: 'v1:mint:leaf', cover_svg: COVER_SVG }] });
  assert(two.isError && two.content[0].text.includes('at most one new cover'), two.content[0].text);
  const same = await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: origins, name: 'Coffee origins', cover_style: 'v1:peach:leaf' }] });
  assert(!same.isError && said(same).up_to_date === true, same.content[0].text);
  assert(fake.files.length === 1, 'something was stored');
});

Deno.test('saving takes each lesson on its own, and a picture replaces the old one', async () => {
  const fake = backend();
  const draft = await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: coffee, name: 'Brewing coffee at home', cover_svg: COVER_SVG }] });
  const picture = said(draft).lessons[0].changes.cover_picture as string;
  const result = await call(fake.client, 'update_lessons', { lessons: [
    { lesson_id: coffee, name: 'Brewing coffee at home', cover_picture: picture },
    { lesson_id: origins, cover_picture: '99999999-2222-4333-8444-555555555555.png' },
    { lesson_id: theirs, name: 'Mine now' },
  ] });
  const answer = said(result);
  assert(answer.lessons_saved === 1, JSON.stringify(answer));
  assert(fake.lessons[0].name === 'Brewing coffee at home' && fake.lessons[0].cover_style === `v2:image:user-a/${coffee}/${picture}`, JSON.stringify(fake.lessons[0]));
  assert(fake.removed.includes(`user-a/${coffee}/${oldPicture}`), 'the picture it replaced was kept');
  assert(answer.results[1].saved === false && /no longer there/.test(answer.results[1].error) && fake.lessons[1].cover_style === 'v1:peach:leaf', JSON.stringify(answer.results[1]));
  assert(answer.results[2].saved === false && fake.lessons[2].name === 'Not yours', 'another person’s lesson was changed');
  const bad = await call(fake.client, 'update_lessons', { lessons: [{ lesson_id: coffee, cover_picture: '../user-b/x.png' }] });
  assert(bad.isError, 'a picture outside the lesson’s folder was accepted');
});

Deno.test('a drafted picture nobody saved is cleared by a later draft, once it is old', async () => {
  const fake = backend();
  const stale = `user-a/${coffee}/22222222-2222-4333-8444-555555555555.png`;
  const fresh = `user-a/${coffee}/33333333-2222-4333-8444-555555555555.png`;
  fake.files.push({ path: stale, type: 'image/png', bytes: PNG, made: Date.now() - 2 * 24 * 60 * 60 * 1000 }, { path: fresh, type: 'image/png', bytes: PNG, made: Date.now() - 60 * 1000 });
  fake.files[0].made = Date.now() - 30 * 24 * 60 * 60 * 1000; // the cover itself, old but in use
  await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: coffee, cover_svg: COVER_SVG }] });
  assert(fake.removed.includes(stale), 'an old unsaved picture was kept');
  assert(!fake.removed.includes(fresh) && !fake.removed.includes(`user-a/${coffee}/${oldPicture}`), 'a recent draft or the cover in use was removed');
});

Deno.test('the draft asks ChatGPT for files in the shape it requires, and is the only tool that does', async () => {
  const fake = backend();
  const tools = (await send(fake.client, 'tools/list', {})).result?.tools as Array<{ name: string; inputSchema: { properties: Record<string, { items?: { $ref?: string } }>; $defs?: Record<string, { properties: Record<string, unknown>; required: string[] }> }; _meta?: Record<string, unknown> }>;
  const tool = tools.find((entry) => entry.name === 'draft_lesson_edits');
  assert(tool && JSON.stringify(tool._meta?.['openai/fileParams']) === '["files"]', JSON.stringify(tool?._meta));
  assert(tool.inputSchema.properties.files.items?.$ref === '#/$defs/OpenAIFile', JSON.stringify(tool.inputSchema.properties.files));
  const file = tool.inputSchema.$defs?.OpenAIFile;
  assert(file && ['download_url', 'file_id', 'mime_type', 'file_name'].every((key) => key in file.properties), JSON.stringify(tool.inputSchema.$defs));
  assert(JSON.stringify([...file.required].sort()) === '["download_url","file_id"]', JSON.stringify(file.required));
  assert(tools.filter((entry) => entry._meta?.['openai/fileParams']).length === 1, 'another tool asks for files');
});

Deno.test('with the lesson view, saving leaves the model, and pages may show pictures from storage alone', async () => {
  const fake = backend();
  const views: MemqViews = { 'lesson-edits': '<!doctype html><title>lessons</title>' };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Array<{ name: string; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } }>;
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_lesson_edits')?._meta?.ui?.resourceUri === viewUri('lesson-edits', views['lesson-edits'] as string), 'the draft does not name its page');
  assert(by.get('update_lessons')?._meta?.ui?.visibility?.join() === 'app', 'saving lessons is still offered to the model');
  assert(!by.get('update_lesson')?._meta?.ui?.visibility, 'update_lesson was taken from the model');
  const page = (await send(fake.client, 'resources/read', { uri: viewUri('lesson-edits', views['lesson-edits'] as string) }, views, 'https://project.supabase.example/')).result?.contents as Array<{ _meta: { ui: { csp: { resourceDomains: string[]; connectDomains: string[] } }; 'openai/widgetCSP': { resource_domains: string[]; connect_domains: string[] } } }>;
  const meta = page[0]._meta;
  assert(JSON.stringify(meta.ui.csp) === '{"connectDomains":[],"resourceDomains":["https://project.supabase.example"]}', JSON.stringify(meta.ui));
  assert(JSON.stringify(meta['openai/widgetCSP']) === '{"connect_domains":[],"resource_domains":["https://project.supabase.example"]}', JSON.stringify(meta));
});

Deno.test('a deadline is drafted for the person to see, saved or cleared, and no longer set without a view', async () => {
  const fake = backend();
  const draft = await call(fake.client, 'draft_lesson_edits', { lessons: [
    { lesson_id: coffee, deadline: '2027-01-15T00:00:00+01:00' },
    // The same moment written another way is no change.
    { lesson_id: origins, deadline: '2026-12-19T23:00:00Z' },
  ] });
  assert(!draft.isError, draft.content[0].text);
  const view = draft.structuredContent as { lessons: Array<{ id: string; deadline: string | null; changes: Record<string, unknown> }> };
  assert(view.lessons.length === 1 && view.lessons[0].id === coffee && view.lessons[0].changes.deadline === '2027-01-15T00:00:00+01:00' && view.lessons[0].deadline == null, JSON.stringify(view));
  assert(fake.updates.length === 0, 'a draft changed a lesson');
  const cleared = await call(fake.client, 'draft_lesson_edits', { lessons: [{ lesson_id: origins, deadline: null }] });
  const shown = (cleared.structuredContent as { lessons: Array<{ deadline: string | null; changes: Record<string, unknown> }> }).lessons[0];
  assert(shown.changes.deadline === null && shown.deadline === '2026-12-20T00:00:00+01:00', JSON.stringify(shown));

  const saved = said(await call(fake.client, 'update_lessons', { lessons: [{ lesson_id: coffee, deadline: '2027-01-15T00:00:00+01:00' }, { lesson_id: origins, deadline: null }] }));
  assert(saved.lessons_saved === 2 && fake.lessons[0].deadline === '2027-01-15T00:00:00+01:00' && fake.lessons[1].deadline === null, JSON.stringify(fake.lessons.slice(0, 2)));
  const bad = await call(fake.client, 'update_lessons', { lessons: [{ lesson_id: coffee, deadline: 'next Friday' }] });
  assert(bad.isError, 'a deadline that is not a date was accepted');
  // update_lesson has no view; a deadline goes through draft_lesson_edits instead.
  const direct = await call(fake.client, 'update_lesson', { lesson_id: coffee, deadline: null });
  assert(direct.isError && fake.lessons[0].deadline === '2027-01-15T00:00:00+01:00', direct.content[0].text);
});
