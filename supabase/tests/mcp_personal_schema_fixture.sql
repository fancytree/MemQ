-- Isolated empty staging only. Representative fields and owner policies from the
-- 2026-11-16 metadata audit; this is NOT a complete production schema clone.
BEGIN;
DO $$
DECLARE n text;
BEGIN
  FOREACH n IN ARRAY ARRAY['profiles','user_daily_progress','user_term_progress','ai_usage','chat_threads','chat_messages'] LOOP
    IF to_regclass(format('public.%I',n)) IS NOT NULL THEN
      RAISE EXCEPTION 'Personal fixture requires empty table: %', n;
    END IF;
  END LOOP;
END $$;
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  is_pro boolean NOT NULL DEFAULT false, pro_expires_at timestamptz, subscription_plan text
);
CREATE TABLE public.user_daily_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL, questions_completed integer DEFAULT 0, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), UNIQUE(user_id,date)
);
CREATE TABLE public.user_term_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  term_id uuid NOT NULL REFERENCES public.terms(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'New',
  step_index integer NOT NULL DEFAULT 0, next_review_at timestamptz, last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), ease real NOT NULL DEFAULT 1, lapses integer NOT NULL DEFAULT 0, UNIQUE(user_id,term_id)
);
CREATE TABLE public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  thread_id text NOT NULL UNIQUE, title text, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), mode text DEFAULT 'ask' CHECK(mode IN ('ask','vocab_lookup','practice'))
);
CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), thread_id text NOT NULL REFERENCES public.chat_threads(thread_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, role text NOT NULL CHECK(role IN ('user','assistant','system')),
  content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_daily_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_term_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_select ON public.profiles FOR SELECT TO authenticated USING (auth.uid()=id);
CREATE POLICY profile_insert ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid()=id);
CREATE POLICY profile_update ON public.profiles FOR UPDATE TO authenticated USING (auth.uid()=id) WITH CHECK (auth.uid()=id);
CREATE POLICY daily_own ON public.user_daily_progress FOR ALL TO authenticated USING (auth.uid()=user_id);
CREATE POLICY term_progress_own ON public.user_term_progress FOR ALL TO authenticated USING (auth.uid()=user_id) WITH CHECK (auth.uid()=user_id);
CREATE POLICY usage_select ON public.ai_usage FOR SELECT TO authenticated USING (auth.uid()=user_id);
CREATE POLICY usage_insert ON public.ai_usage FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);
CREATE POLICY thread_select ON public.chat_threads FOR SELECT TO authenticated USING (auth.uid()=user_id);
CREATE POLICY thread_insert ON public.chat_threads FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);
CREATE POLICY thread_update ON public.chat_threads FOR UPDATE TO authenticated USING (auth.uid()=user_id);
CREATE POLICY message_own ON public.chat_messages FOR ALL TO authenticated USING (auth.uid()=user_id) WITH CHECK (auth.uid()=user_id);
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (id) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_daily_progress, public.user_term_progress, public.ai_usage, public.chat_threads, public.chat_messages TO authenticated;
COMMIT;
