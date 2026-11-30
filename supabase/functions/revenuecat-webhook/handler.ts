// RevenueCat → "You're Pro now" email.
//
// RevenueCat posts every subscription event here. Only the first purchase sends
// anything: renewals, cancellations and RevenueCat's own TEST event are answered
// 200 and ignored. A failed send answers 500 so RevenueCat tries again later.

import { WELCOME_PRO_HTML, WELCOME_PRO_SUBJECT, WELCOME_PRO_TEXT } from './welcomeEmail.ts';

export interface Mail { to: string; subject: string; html: string; text: string }

export interface Deps {
  /** What RevenueCat sends in the Authorization header, with or without "Bearer ". */
  secret: string;
  findEmail(userId: string): Promise<string | null>;
  /** Records that this person is being welcomed; false if they already were. */
  claim(userId: string): Promise<boolean>;
  /** Undoes a claim when the send failed, so a retry can send it. */
  release(userId: string): Promise<void>;
  send(mail: Mail): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Accepts the secret alone or as "Bearer <secret>", ignoring stray spaces
 *  pasted into RevenueCat's field. Logs why it refused, never the value. */
function authorised(header: string | null, secret: string) {
  if (!secret) { console.warn('refused: REVENUECAT_WEBHOOK_SECRET is not set'); return false; }
  if (!header) { console.warn('refused: no Authorization header'); return false; }
  const given = header.trim().replace(/^bearer\s+/i, '').trim();
  if (sameText(given, secret.trim())) return true;
  console.warn(`refused: Authorization does not match (got ${given.length} characters after "Bearer", expected ${secret.trim().length})`);
  return false;
}

/** The app logs in to RevenueCat with the Supabase user id; a purchase made
 *  before sign-in carries an anonymous id, with the real one among its aliases. */
export function userIdsOf(event: Record<string, unknown>): string[] {
  const ids = [event.app_user_id, event.original_app_user_id, ...(Array.isArray(event.aliases) ? event.aliases : [])];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)))];
}

export function createHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'POST only' });
    if (!authorised(req.headers.get('Authorization'), deps.secret)) return json(401, { error: 'unauthorised' });

    let event: Record<string, unknown>;
    try {
      const body = await req.json();
      event = body?.event;
      if (!event || typeof event !== 'object') throw new Error('no event');
    } catch {
      return json(400, { error: 'expected a RevenueCat event' });
    }

    if (event.type !== 'INITIAL_PURCHASE') return json(200, { skipped: 'not a first purchase' });

    let userId: string | null = null;
    let email: string | null = null;
    for (const id of userIdsOf(event)) {
      email = await deps.findEmail(id);
      if (email) { userId = id; break; }
    }
    if (!userId || !email) return json(200, { skipped: 'no MemQ account with an email' });

    if (!(await deps.claim(userId))) return json(200, { skipped: 'already welcomed' });

    try {
      await deps.send({ to: email, subject: WELCOME_PRO_SUBJECT, html: WELCOME_PRO_HTML, text: WELCOME_PRO_TEXT });
    } catch (error) {
      await deps.release(userId);
      console.error('welcome email failed', error instanceof Error ? error.message : error);
      return json(500, { error: 'send failed' });
    }
    return json(200, { sent: true });
  };
}
