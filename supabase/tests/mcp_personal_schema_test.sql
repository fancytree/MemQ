-- Local disposable test only. JWT claims are simulated; hosted Auth is tested separately.
\set ON_ERROR_STOP on
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
INSERT INTO public.lessons (id,user_id,name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',auth.uid(),'Test');
INSERT INTO public.terms (id,lesson_id,term,definition) VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Example','Sample');
INSERT INTO public.profiles (id) VALUES (auth.uid());
INSERT INTO public.user_daily_progress (user_id,date) VALUES (auth.uid(),current_date);
INSERT INTO public.user_term_progress (user_id,term_id) VALUES (auth.uid(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
INSERT INTO public.ai_usage (user_id,feature) VALUES (auth.uid(),'test');
INSERT INTO public.chat_threads (user_id,thread_id) VALUES (auth.uid(),'isolated-test-thread');
INSERT INTO public.chat_messages (user_id,thread_id,role,content) VALUES (auth.uid(),'isolated-test-thread','user','sample');
DO $$ DECLARE n text; c integer; BEGIN
  FOREACH n IN ARRAY ARRAY['profiles','user_daily_progress','user_term_progress','ai_usage','chat_threads','chat_messages'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',n) INTO c;
    IF c<>1 THEN RAISE EXCEPTION 'direct session cannot read %',n; END IF;
  END LOOP;
END $$;
SET request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","client_id":"test-client"}';
DO $$ DECLARE n text; c integer; BEGIN
  FOREACH n IN ARRAY ARRAY['profiles','user_daily_progress','user_term_progress','ai_usage','chat_threads','chat_messages'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',n) INTO c;
    IF c<>0 THEN RAISE EXCEPTION 'OAuth can read %',n; END IF;
  END LOOP;
  FOREACH n IN ARRAY ARRAY['profiles','user_daily_progress','user_term_progress','ai_usage','chat_threads','chat_messages'] LOOP
    BEGIN
      IF n='profiles' THEN EXECUTE 'UPDATE public.profiles SET updated_at=updated_at';
      ELSE EXECUTE format('UPDATE public.%I SET user_id=user_id',n); END IF;
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c<>0 THEN RAISE EXCEPTION 'OAuth updated %',n; END IF;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      EXECUTE format('DELETE FROM public.%I',n);
      GET DIAGNOSTICS c = ROW_COUNT;
      IF c<>0 THEN RAISE EXCEPTION 'OAuth deleted from %',n; END IF;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  BEGIN INSERT INTO public.profiles (id) VALUES (auth.uid()); RAISE EXCEPTION 'OAuth profile insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.user_daily_progress (user_id,date) VALUES (auth.uid(),current_date+1); RAISE EXCEPTION 'OAuth daily insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.user_term_progress (user_id,term_id) VALUES (auth.uid(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'); RAISE EXCEPTION 'OAuth term progress insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.ai_usage (user_id,feature) VALUES (auth.uid(),'other'); RAISE EXCEPTION 'OAuth usage insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.chat_threads (user_id,thread_id) VALUES (auth.uid(),'oauth-thread'); RAISE EXCEPTION 'OAuth thread insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.chat_messages (user_id,thread_id,role,content) VALUES (auth.uid(),'isolated-test-thread','user','other'); RAISE EXCEPTION 'OAuth message insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF (SELECT count(*) FROM public.lessons)<>1 OR (SELECT count(*) FROM public.terms)<>1 THEN RAISE EXCEPTION 'OAuth lost core access'; END IF;
END $$;
RESET ROLE;
SELECT 'Representative personal schema OAuth restriction passed' AS result;
