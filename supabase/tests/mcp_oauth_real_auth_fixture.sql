-- Disposable empty project only: representative personal tables for real OAuth tests.
BEGIN;
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['user_daily_progress', 'profiles', 'ai_usage', 'chat_threads', 'chat_messages', 'user_term_progress'] LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      RAISE EXCEPTION 'OAuth RLS fixture requires empty test table: %', table_name;
    END IF;
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY['user_daily_progress', 'profiles', 'ai_usage', 'chat_threads', 'chat_messages'] LOOP
    EXECUTE format('CREATE TABLE public.%I (user_id uuid NOT NULL, value int NOT NULL)', table_name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY test_owner ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', table_name);
  END LOOP;
END $$;
CREATE TABLE public.user_term_progress (term_id uuid NOT NULL REFERENCES public.terms(id) ON DELETE CASCADE, user_id uuid NOT NULL, value int NOT NULL);
ALTER TABLE public.user_term_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY test_owner ON public.user_term_progress FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_term_progress TO authenticated;
COMMIT;
