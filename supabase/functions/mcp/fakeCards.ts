import { createMcpHandler } from 'npm:@modelcontextprotocol/server@^2.0.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { createMemqServer, type MemqViews } from './tools.ts';
import { allowance, allowanceTable, type Allowance } from './fakeAllowance.ts';

// An in-memory MemQ for the tests of deleting and moving: lessons, their cards,
// and the cover pictures in storage, read and written as the tools do.

export function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

export const coffee = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
export const origins = '7d1c1c1e-1111-4222-8333-944444444444';
export const theirs = '0b1c2d3e-4f50-4a61-8b72-9c83d4e5f607';
export const press = 'c0ffee00-0000-4000-8000-000000000001';
export const moka = 'c0ffee00-0000-4000-8000-000000000002';
export const kenya = 'c0ffee00-0000-4000-8000-000000000003';
export const notMine = 'c0ffee00-0000-4000-8000-000000000004';
export const picture = '11111111-2222-4333-8444-555555555555.png';

type Lesson = { id: string; user_id: string; name: string; learning_mode: string; cover_style: string | null };
type Card = { id: string; lesson_id: string; term: string; definition: string; explanation?: string | null; language_data?: Record<string, unknown> | null; content_revision?: string };

/** user-a has two lessons, one with a picture cover, and three cards; someone
 *  else has a lesson with a card. Deleting a lesson deletes its cards, as the
 *  database does. */
export function backend(saves: Allowance = allowance()) {
  const lessons: Lesson[] = [
    { id: coffee, user_id: 'user-a', name: 'Coffee brewing methods', learning_mode: 'knowledge', cover_style: `v2:image:user-a/${coffee}/${picture}` },
    { id: origins, user_id: 'user-a', name: 'Coffee origins', learning_mode: 'knowledge', cover_style: 'v1:peach:leaf' },
    { id: theirs, user_id: 'user-b', name: 'Not yours', learning_mode: 'knowledge', cover_style: null },
  ];
  const cards: Card[] = [
    { id: press, lesson_id: coffee, term: 'French press', definition: 'Steeped, then pressed.' },
    { id: moka, lesson_id: coffee, term: 'Moka pot', definition: 'Steam pressure.' },
    { id: kenya, lesson_id: origins, term: 'Kenya', definition: 'Bright and fruity.' },
    { id: notMine, lesson_id: theirs, term: 'Secret', definition: 'Not yours.' },
  ];
  const files = [`user-a/${coffee}/${picture}`, `user-a/${coffee}/22222222-2222-4333-8444-555555555555.svg`, `user-a/${origins}/33333333-2222-4333-8444-555555555555.png`];
  const deletes: string[] = [];
  const updates: string[] = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    // The one database function these tests reach: editing a card with its
    // questions. It checks the card is the person's, merges language details, and
    // gives the card a new revision when its wording changes.
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      assert(name === 'mcp_update_card_with_practice', `unexpected function ${name}`);
      const card = cards.find((item) => item.id === args.p_card_id && item.lesson_id === args.p_lesson_id);
      const lesson = lessons.find((item) => item.id === args.p_lesson_id && item.user_id === 'user-a');
      if (!card || !lesson) return { data: null, error: { message: 'not accessible' } };
      const changes = { ...(args.p_changes as Record<string, unknown>) };
      if (changes.language_data) changes.language_data = { ...(card.language_data || {}), ...(changes.language_data as Record<string, unknown>) };
      Object.assign(card, changes, { content_revision: crypto.randomUUID() });
      return { data: { card: { ...card }, questions_created: (args.p_questions as unknown[]).length }, error: null };
    },
    storage: {
      from(bucket: string) {
        assert(bucket === 'lesson-covers', `unexpected bucket ${bucket}`);
        return {
          async list(folder: string) { return { data: files.filter((path) => path.startsWith(`${folder}/`)).map((path) => ({ name: path.slice(folder.length + 1) })), error: null }; },
          async remove(paths: string[]) { for (const path of paths) { const at = files.indexOf(path); if (at >= 0) files.splice(at, 1); } return { data: [], error: null }; },
          async createSignedUrls(paths: string[]) { return { data: paths.map((path) => ({ path, signedUrl: `https://storage.example.test/sign/${path}?token=t`, error: null })), error: null }; },
        };
      },
    },
    from(table: string) {
      if (table === 'profiles' || table === 'ai_usage') return allowanceTable(table, saves);
      assert(table === 'lessons' || table === 'terms', `unexpected table ${table}`);
      const filters: Array<[string, unknown]> = [];
      let within: string[] | null = null;
      let removing = false;
      let change: Record<string, unknown> | null = null;
      let columns = '';
      const owner = (card: Card) => lessons.find((lesson) => lesson.id === card.lesson_id);
      const value = (row: Record<string, unknown>, key: string) => key.startsWith('lessons.') ? (owner(row as Card) as Record<string, unknown> | undefined)?.[key.slice(8)] : row[key];
      const matching = () => ((table === 'lessons' ? lessons : cards) as Array<Record<string, unknown>>)
        .filter((row) => filters.every(([key, wanted]) => value(row, key) === wanted) && (!within || within.includes(row.id as string)));
      const q = {
        select(text = '') { columns = text; return q; },
        eq(key: string, wanted: unknown) { filters.push([key, wanted]); return q; },
        in(_key: string, values: string[]) { within = values; return q; },
        delete() { removing = true; return q; },
        update(value: Record<string, unknown>) { change = value; return q; },
        order() { return q; },
        maybeSingle() { return new Promise((resolve) => q.then((result) => resolve({ ...result, data: (result.data as unknown[])[0] ?? null }))); },
        range(from: number, to: number) { return { then: (resolve: (value: { data: unknown; error: null }) => void) => q.then((result) => resolve({ ...result, data: (result.data as unknown[]).slice(from, to + 1) })) }; },
        then(resolve: (value: { data: unknown; error: null }) => void) {
          const rows = matching();
          if (change) for (const row of rows) { Object.assign(row, change); updates.push(`${table}:${row.id}`); }
          if (removing) {
            for (const row of rows) {
              deletes.push(`${table}:${row.id}`);
              if (table === 'lessons') {
                lessons.splice(lessons.indexOf(row as Lesson), 1);
                for (const card of cards.filter((item) => item.lesson_id === row.id)) cards.splice(cards.indexOf(card), 1);
              } else cards.splice(cards.indexOf(row as Card), 1);
            }
          }
          resolve({ data: rows.map((row) => {
            if (columns.includes('terms(count)')) return { ...row, terms: [{ count: cards.filter((card) => card.lesson_id === row.id).length }] };
            if (columns.includes('lessons!inner')) return { ...row, lessons: { ...owner(row as Card) } };
            return { ...row };
          }), error: null });
        },
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, lessons, cards, files, deletes, updates, rpcCalls, saves };
}

export async function send(client: SupabaseClient, method: string, params: unknown, views?: MemqViews) {
  const handler = createMcpHandler(() => createMemqServer(client, 'user-a', views));
  const response = await handler.fetch(new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  const text = await response.text();
  const json = text.trimStart().startsWith('{') ? text : (text.split('\n').find((line) => line.startsWith('data: ')) ?? '').slice(6);
  return JSON.parse(json) as { result?: Record<string, unknown> };
}
export type Result = { content: Array<{ text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean };
export const call = async (client: SupabaseClient, name: string, args: unknown) => (await send(client, 'tools/call', { name, arguments: args })).result as Result;
export const said = (result: Result) => JSON.parse(result.content[0].text);
