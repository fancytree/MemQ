-- Replace a card's practice questions, and edit a card together with its questions.
--
-- A question written before its card changed is stale, and practice leaves it out.
-- Until now the only way back was to add new questions beside the stale ones and
-- delete the old one by one, in separate calls, any of which could fail alone. Both
-- functions here do the whole of it in one transaction: what was there goes, what
-- is supplied arrives, and if anything supplied is refused nothing has changed.
--
-- Neither repeats the question rules. They hand the questions, with the card and
-- its revision attached, to mcp_add_practice_questions, which already holds them.

CREATE OR REPLACE FUNCTION public.mcp_replace_card_questions(p_lesson_id uuid, p_cards jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE flat jsonb; saved jsonb; n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' OR jsonb_array_length(p_cards) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Invalid card batch';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lessons WHERE id=p_lesson_id AND user_id=auth.uid()) THEN RAISE EXCEPTION 'Lesson not found or inaccessible'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_cards) AS c
    WHERE jsonb_typeof(c) <> 'object'
      OR jsonb_typeof(c->'card_id') IS DISTINCT FROM 'string'
      OR jsonb_typeof(c->'card_revision') IS DISTINCT FROM 'string'
      OR jsonb_typeof(c->'questions') IS DISTINCT FROM 'array'
      OR jsonb_array_length(c->'questions') NOT BETWEEN 1 AND 10
      OR EXISTS (SELECT 1 FROM jsonb_array_elements(c->'questions') q WHERE jsonb_typeof(q) <> 'object')
  ) THEN RAISE EXCEPTION 'Invalid card batch'; END IF;
  -- A card named twice would have its second set of questions replace its first.
  IF (SELECT count(DISTINCT c->>'card_id') FROM jsonb_array_elements(p_cards) c) <> jsonb_array_length(p_cards) THEN
    RAISE EXCEPTION 'Invalid card batch';
  END IF;
  -- Each card must be in this lesson and unchanged since it was read. Locked, so an
  -- edit cannot land between this check and the questions being written against it.
  PERFORM 1 FROM public.terms t
    WHERE t.lesson_id = p_lesson_id AND t.id::text IN (SELECT c->>'card_id' FROM jsonb_array_elements(p_cards) c)
    FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_cards) c
    WHERE NOT EXISTS (SELECT 1 FROM public.terms t WHERE t.lesson_id=p_lesson_id AND t.id::text=c->>'card_id' AND t.content_revision::text=c->>'card_revision')
  ) THEN RAISE EXCEPTION 'Card changed or not found; reload it before replacing its questions'; END IF;

  SELECT jsonb_agg(q || jsonb_build_object('card_id', c->>'card_id', 'card_revision', c->>'card_revision'))
    INTO flat FROM jsonb_array_elements(p_cards) c, jsonb_array_elements(c->'questions') q;

  DELETE FROM public.questions WHERE term_id::text IN (SELECT c->>'card_id' FROM jsonb_array_elements(p_cards) c);
  saved := public.mcp_add_practice_questions(p_lesson_id, flat);
  n := (saved->>'questions_created')::integer;
  RETURN jsonb_build_object('lesson_id', p_lesson_id, 'cards_updated', jsonb_array_length(p_cards), 'questions_created', n);
END $$;
REVOKE ALL ON FUNCTION public.mcp_replace_card_questions(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_replace_card_questions(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.mcp_update_card_with_practice(p_lesson_id uuid, p_card_id uuid, p_changes jsonb, p_questions jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE card jsonb; flat jsonb; saved jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' OR jsonb_array_length(p_questions) NOT BETWEEN 1 AND 10
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_questions) q WHERE jsonb_typeof(q) <> 'object') THEN
    RAISE EXCEPTION 'Invalid question batch';
  END IF;
  -- Checks ownership and the fields, and leaves the card with the revision the new
  -- questions are written against.
  card := public.mcp_update_card(p_lesson_id, p_card_id, p_changes);
  SELECT jsonb_agg(q || jsonb_build_object('card_id', p_card_id::text, 'card_revision', card->>'content_revision'))
    INTO flat FROM jsonb_array_elements(p_questions) q;
  DELETE FROM public.questions WHERE term_id = p_card_id;
  saved := public.mcp_add_practice_questions(p_lesson_id, flat);
  RETURN jsonb_build_object('card', card, 'questions_created', (saved->>'questions_created')::integer);
END $$;
REVOKE ALL ON FUNCTION public.mcp_update_card_with_practice(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_update_card_with_practice(uuid, uuid, jsonb, jsonb) TO authenticated;
