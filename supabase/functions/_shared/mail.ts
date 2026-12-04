// Sending MemQ's own emails (not Supabase Auth's) through Zoho.
//
// Secrets: SMTP_PASSWORD (Zoho app password "MemQ webhook").
// Optional: SMTP_USER (defaults to admin@riverstudio.cc, the mailbox Supabase Auth's
// SMTP also signs in as; noreply@ and support@ are aliases of it).
// Zoho's SSL port 465, because Edge Functions may not connect out on 25 or 587.

// @ts-ignore - Deno npm import
import nodemailer from 'npm:nodemailer@6.9.16';

export interface Mail { to: string; subject: string; html: string; text: string }

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendMail(mail: Mail): Promise<void> {
  transport ??= nodemailer.createTransport({
    host: 'smtp.zoho.eu',
    port: 465,
    secure: true,
    auth: { user: Deno.env.get('SMTP_USER') ?? 'admin@riverstudio.cc', pass: Deno.env.get('SMTP_PASSWORD') ?? '' },
  });
  await transport.sendMail({
    from: '"MemQ" <noreply@riverstudio.cc>',
    // A reply reaches a person rather than the no-reply alias.
    replyTo: 'support@riverstudio.cc',
    ...mail,
  });
}
