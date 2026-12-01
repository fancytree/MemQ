// Supabase Edge Function — welcome a new account (verify_jwt = false: the caller
// is the database; see handler.ts for why no secret is needed).

// @ts-ignore - Deno remote import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendMail } from '../_shared/mail.ts';
import { createHandler } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(createHandler({
  async findAccount(userId) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data?.user) return null;
    return { email: data.user.email ?? null, createdAt: data.user.created_at };
  },

  async claim(userId) {
    const { data, error } = await admin
      .from('welcome_emails')
      .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
      .select('user_id');
    if (error) throw error;
    return (data ?? []).length > 0;
  },

  async release(userId) {
    await admin.from('welcome_emails').delete().eq('user_id', userId);
  },

  send: sendMail,
}));
