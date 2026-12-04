import { type Account, createHandler, type Deps, FRESH_MS, type Mail } from './handler.ts';
import { WELCOME_HTML } from './welcomeEmail.ts';

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

const NOW = Date.parse('2026-11-30T15:00:00Z');
const NEW = '11111111-2222-4333-8444-555555555555';
const OLD = '22222222-2222-4333-8444-555555555555';
const NO_EMAIL = '33333333-2222-4333-8444-555555555555';

const accounts: Record<string, Account> = {
  [NEW]: { email: 'new@example.com', createdAt: new Date(NOW - 5_000).toISOString() },
  [OLD]: { email: 'old@example.com', createdAt: new Date(NOW - FRESH_MS - 1).toISOString() },
  [NO_EMAIL]: { email: null, createdAt: new Date(NOW).toISOString() },
};

function fakes(over: Partial<Deps> = {}) {
  const sent: Mail[] = [];
  const claimed = new Set<string>();
  const deps: Deps = {
    findAccount: async (id) => accounts[id] ?? null,
    claim: async (id) => (claimed.has(id) ? false : (claimed.add(id), true)),
    release: async (id) => { claimed.delete(id); },
    send: async (mail) => { sent.push(mail); },
    now: () => NOW,
    ...over,
  };
  return { handle: createHandler(deps), sent, claimed };
}

const post = (body: unknown) => new Request('http://x/', { method: 'POST', body: JSON.stringify(body) });

Deno.test('a new account is welcomed once', async () => {
  const { handle, sent } = fakes();
  assert((await handle(post({ user_id: NEW }))).status === 200, 'first call');
  assert(sent.length === 1 && sent[0].to === 'new@example.com' && sent[0].subject === 'Welcome to MemQ', JSON.stringify(sent));
  await handle(post({ user_id: NEW }));
  assert(sent.length === 1, 'welcomed twice');
});

Deno.test('an existing account is never welcomed, whoever asks', async () => {
  const { handle, sent } = fakes();
  const res = await handle(post({ user_id: OLD }));
  assert(res.status === 200 && sent.length === 0, 'old account welcomed');
});

Deno.test('no email, unknown id, or no id: nothing sent', async () => {
  const { handle, sent } = fakes();
  assert((await handle(post({ user_id: NO_EMAIL }))).status === 200, 'no email');
  assert((await handle(post({ user_id: '44444444-2222-4333-8444-555555555555' }))).status === 200, 'unknown');
  assert((await handle(post({}))).status === 400, 'missing id');
  assert((await handle(post({ user_id: 'not-a-uuid' }))).status === 400, 'bad id');
  assert((await handle(new Request('http://x/'))).status === 405, 'GET');
  assert(sent.length === 0, 'sent something');
});

Deno.test('a failed send is reported and can be retried', async () => {
  let fail = true;
  const sent: Mail[] = [];
  const { handle, claimed } = fakes({ send: async (m) => { if (fail) throw new Error('smtp down'); sent.push(m); } });
  assert((await handle(post({ user_id: NEW }))).status === 500, 'failure hidden');
  assert(!claimed.has(NEW), 'claim kept');
  fail = false;
  assert((await handle(post({ user_id: NEW }))).status === 200 && sent.length === 1, 'retry');
});

Deno.test('the email matches its design source', async () => {
  const src = await Deno.readTextFile(new URL('../../templates/welcome.html', import.meta.url));
  assert(src.replace(/<!--[\s\S]*?-->\n/, '') === WELCOME_HTML, 'welcomeEmail.ts is out of date with supabase/templates/welcome.html');
  assert(!WELCOME_HTML.includes('{{'), 'unfilled placeholder');
});
