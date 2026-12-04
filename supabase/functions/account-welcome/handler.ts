// A new account → "Welcome to MemQ".
//
// Called by the database (the on_auth_user_created_welcome trigger, through
// pg_net) with the new user's id, for every way of signing up: email, Google,
// Apple. It needs no secret, because it can only ever do what the trigger would
// have: it sends to an account made in the last few minutes, and only once. A
// call from anyone else can at most welcome a brand-new person a moment early.

import { WELCOME_HTML, WELCOME_SUBJECT, WELCOME_TEXT } from './welcomeEmail.ts';

export interface Mail { to: string; subject: string; html: string; text: string }

export interface Account { email: string | null; createdAt: string }

export interface Deps {
  findAccount(userId: string): Promise<Account | null>;
  /** Records that this person is being welcomed; false if they already were. */
  claim(userId: string): Promise<boolean>;
  /** Undoes a claim when the send failed. */
  release(userId: string): Promise<void>;
  send(mail: Mail): Promise<void>;
  now?: () => number;
}

/** How new an account must be to be welcomed. */
export const FRESH_MS = 15 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function createHandler(deps: Deps) {
  const now = deps.now ?? Date.now;
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'POST only' });

    let userId: unknown;
    try { userId = (await req.json())?.user_id; } catch { /* answered below */ }
    if (typeof userId !== 'string' || !UUID.test(userId)) return json(400, { error: 'expected user_id' });

    const account = await deps.findAccount(userId);
    if (!account?.email) return json(200, { skipped: 'no account with an email' });

    const age = now() - Date.parse(account.createdAt);
    if (!(age >= 0 && age <= FRESH_MS)) return json(200, { skipped: 'not a new account' });

    if (!(await deps.claim(userId))) return json(200, { skipped: 'already welcomed' });

    try {
      await deps.send({ to: account.email, subject: WELCOME_SUBJECT, html: WELCOME_HTML, text: WELCOME_TEXT });
    } catch (error) {
      await deps.release(userId);
      console.error('welcome email failed', error instanceof Error ? error.message : error);
      return json(500, { error: 'send failed' });
    }
    return json(200, { sent: true });
  };
}
