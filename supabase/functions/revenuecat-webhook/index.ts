// Supabase Edge Function — RevenueCat webhook (verify_jwt = false: RevenueCat
// signs in with its own Authorization header, checked in handler.ts).
//
// Secrets: REVENUECAT_WEBHOOK_SECRET, and the mail ones in _shared/mail.ts.

// @ts-ignore - Deno remote import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendMail } from '../_shared/mail.ts';
import { createHandler } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(createHandler({
  secret: Deno.env.get('REVENUECAT_WEBHOOK_SECRET') ?? '',

  async findEmail(userId) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data?.user) return null;
    return data.user.email ?? null;
  },

  async claim(userId) {
    const { data, error } = await admin
      .from('pro_welcome_emails')
      .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
      .select('user_id');
    if (error) throw error;
    return (data ?? []).length > 0;
  },

  async release(userId) {
    await admin.from('pro_welcome_emails').delete().eq('user_id', userId);
  },

  send: sendMail,
}));
