-- Welcome every new account by email ("Welcome to MemQ"), whichever way it signed up.
--
-- On insert into auth.users the trigger asks the account-welcome function to send
-- it, through pg_net, which queues the request and returns at once: signing up
-- never waits on email. Anything that goes wrong here is a warning, never an error,
-- so a broken email can never stop an account being made.
--
-- welcome_emails holds one row per person welcomed, so it is sent once. Only the
-- service role touches it: RLS on, no policies.
--
-- The URL is the hosted project's. A local stack calls it too, with an id the
-- hosted project does not know, which the function answers by sending nothing.

create extension if not exists pg_net with schema extensions;

create table if not exists public.welcome_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.welcome_emails enable row level security;

create or replace function public.welcome_new_account()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.email is not null then
    perform net.http_post(
      url := 'https://sbwkwfqjpbwmacmrprwn.supabase.co/functions/v1/account-welcome',
      body := jsonb_build_object('user_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return new;
exception when others then
  raise warning 'welcome_new_account: %', sqlerrm;
  return new;
end;
$$;

revoke execute on function public.welcome_new_account() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_welcome on auth.users;
create trigger on_auth_user_created_welcome
  after insert on auth.users
  for each row execute function public.welcome_new_account();
