-- One row per person who has been sent the "You're Pro now" email.
-- The revenuecat-webhook function claims the row before sending, so RevenueCat's
-- retries (and a later resubscribe) never send it twice. Only the service role
-- touches this table: RLS is on and there are no policies.
create table if not exists public.pro_welcome_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.pro_welcome_emails enable row level security;
