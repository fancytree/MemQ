import { createHandler, type Deps, type Mail, userIdsOf } from './handler.ts';
import { WELCOME_PRO_HTML } from './welcomeEmail.ts';

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

const ALICE = '11111111-2222-4333-8444-555555555555';

function fakes(over: Partial<Deps> = {}) {
  const sent: Mail[] = [];
  const claimed = new Set<string>();
  const deps: Deps = {
    secret: 'shh',
    findEmail: async (id) => (id === ALICE ? 'alice@example.com' : null),
    claim: async (id) => (claimed.has(id) ? false : (claimed.add(id), true)),
    release: async (id) => { claimed.delete(id); },
    send: async (mail) => { sent.push(mail); },
    ...over,
  };
  return { handle: createHandler(deps), sent, claimed };
}

function post(event: unknown, auth = 'Bearer shh') {
  return new Request('http://x/', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify({ event }) });
}

Deno.test('a first purchase sends the welcome email once', async () => {
  const { handle, sent } = fakes();
  const event = { type: 'INITIAL_PURCHASE', app_user_id: ALICE };
  const first = await handle(post(event));
  assert(first.status === 200, `status ${first.status}`);
  assert(sent.length === 1 && sent[0].to === 'alice@example.com', JSON.stringify(sent));
  assert(sent[0].subject === "You're on MemQ Pro" && sent[0].html.includes('Pro</span> now.'), sent[0].subject);
  // RevenueCat retries, or the same person subscribes again later.
  const again = await handle(post(event));
  assert(again.status === 200 && sent.length === 1, 'sent twice');
});

Deno.test('the secret is checked, with or without Bearer', async () => {
  const { handle, sent } = fakes();
  const event = { type: 'INITIAL_PURCHASE', app_user_id: ALICE };
  assert((await handle(post(event, 'Bearer nope'))).status === 401, 'wrong secret let in');
  assert((await handle(post(event, ''))).status === 401, 'missing secret let in');
  assert((await handle(post(event, 'shh'))).status === 200 && sent.length === 1, 'bare secret refused');
  // Pasted with stray spaces or a lowercase "bearer": still the right secret.
  const { handle: h2, sent: s2 } = fakes();
  assert((await h2(post(event, '  bearer shh '))).status === 200 && s2.length === 1, 'spaces or case refused');
});

Deno.test('other events send nothing', async () => {
  const { handle, sent } = fakes();
  for (const type of ['RENEWAL', 'CANCELLATION', 'TEST', 'EXPIRATION']) {
    const res = await handle(post({ type, app_user_id: ALICE }));
    assert(res.status === 200, `${type} → ${res.status}`);
  }
  assert(sent.length === 0, 'sent on a non-purchase event');
});

Deno.test('a purchase before sign-in finds the account among the aliases', async () => {
  const { handle, sent } = fakes();
  await handle(post({ type: 'INITIAL_PURCHASE', app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', ALICE] }));
  assert(sent.length === 1, 'alias not followed');
  assert(userIdsOf({ app_user_id: '$RCAnonymousID:abc' }).length === 0, 'anonymous id taken as a user');
});

Deno.test('no account, no email, and still 200 so RevenueCat stops retrying', async () => {
  const { handle, sent } = fakes();
  const res = await handle(post({ type: 'INITIAL_PURCHASE', app_user_id: '99999999-2222-4333-8444-555555555555' }));
  assert(res.status === 200 && sent.length === 0, `status ${res.status}`);
});

Deno.test('a failed send answers 500 and lets the retry send it', async () => {
  let fail = true;
  const sent: Mail[] = [];
  const { handle, claimed } = fakes({ send: async (m) => { if (fail) throw new Error('smtp down'); sent.push(m); } });
  const event = { type: 'INITIAL_PURCHASE', app_user_id: ALICE };
  assert((await handle(post(event))).status === 500, 'failure not reported');
  assert(!claimed.has(ALICE), 'claim kept after a failed send');
  fail = false;
  assert((await handle(post(event))).status === 200 && sent.length === 1, 'retry did not send');
});

Deno.test('the email matches its design source', async () => {
  const src = await Deno.readTextFile(new URL('../../templates/welcome-pro.html', import.meta.url));
  const body = src.replace(/<!--[\s\S]*?-->\n/, '');
  assert(body === WELCOME_PRO_HTML, 'welcomeEmail.ts is out of date with supabase/templates/welcome-pro.html');
  assert(!WELCOME_PRO_HTML.includes('{{'), 'unfilled placeholder');
});
