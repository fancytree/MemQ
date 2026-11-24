-- Run after mcp_database.sql and the replace-practice migration in a disposable database.
\set ON_ERROR_STOP on
SET ROLE anon;
DO $$ BEGIN
  IF has_function_privilege(current_user, 'public.mcp_replace_card_questions(uuid,jsonb)', 'EXECUTE') THEN RAISE EXCEPTION 'anonymous question replacement was granted'; END IF;
  IF has_function_privilege(current_user, 'public.mcp_update_card_with_practice(uuid,uuid,jsonb,jsonb)', 'EXECUTE') THEN RAISE EXCEPTION 'anonymous card edit was granted'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SELECT public.mcp_create_lesson('Replace test', null, 'knowledge', '[{"term":"alpha","definition":"first"},{"term":"beta","definition":"second"}]'::jsonb);

DO $$
DECLARE
  lesson uuid := (SELECT id FROM public.lessons WHERE name='Replace test');
  alpha uuid := (SELECT id FROM public.terms WHERE term='alpha' AND lesson_id=(SELECT id FROM public.lessons WHERE name='Replace test'));
  beta uuid := (SELECT id FROM public.terms WHERE term='beta' AND lesson_id=(SELECT id FROM public.lessons WHERE name='Replace test'));
  read_revision uuid;
  current_revision uuid;
  good jsonb := '[{"question_type":"mcq","question_text":"Which comes first?","options":["one","two","three","four","five"],"correct_answer":"one"},{"question_type":"fill_blank","question_text":"Name the first.","correct_answer":"one"}]'::jsonb;
  bad jsonb := '[{"question_type":"fill_blank","question_text":"Name the first.","correct_answer":"one"},{"question_type":"mcq","question_text":"Too few options","options":["one","two","three"],"correct_answer":"one"}]'::jsonb;
  result jsonb;
BEGIN
  SELECT content_revision INTO read_revision FROM public.terms WHERE id=alpha;
  PERFORM public.mcp_add_practice_questions(lesson, jsonb_build_array(
    jsonb_build_object('card_id',alpha,'card_revision',read_revision,'question_type','fill_blank','question_text','Old one','correct_answer','first'),
    jsonb_build_object('card_id',alpha,'card_revision',read_revision,'question_type','fill_blank','question_text','Old two','correct_answer','first')));
  PERFORM public.mcp_add_practice_questions(lesson, jsonb_build_array(
    jsonb_build_object('card_id',beta,'card_revision',(SELECT content_revision FROM public.terms WHERE id=beta),'question_type','fill_blank','question_text','Beta keeps this','correct_answer','second')));

  -- The card changes after it was read: what was written for it is now stale.
  PERFORM public.mcp_update_card(lesson, alpha, '{"definition":"the first letter"}');
  SELECT content_revision INTO current_revision FROM public.terms WHERE id=alpha;
  IF current_revision = read_revision THEN RAISE EXCEPTION 'card edit did not change its revision'; END IF;

  -- Questions written from the old reading are refused, and nothing is removed.
  BEGIN
    PERFORM public.mcp_replace_card_questions(lesson, jsonb_build_array(jsonb_build_object('card_id',alpha,'card_revision',read_revision,'questions',good)));
    RAISE EXCEPTION 'stale revision unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'stale revision unexpectedly accepted' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.questions WHERE term_id=alpha) <> 2 THEN RAISE EXCEPTION 'refused replacement removed questions'; END IF;

  -- One bad question refuses the whole replacement: the old ones are still there.
  BEGIN
    PERFORM public.mcp_replace_card_questions(lesson, jsonb_build_array(jsonb_build_object('card_id',alpha,'card_revision',current_revision,'questions',bad)));
    RAISE EXCEPTION 'invalid question unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'invalid question unexpectedly accepted' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.questions WHERE term_id=alpha AND question_text LIKE 'Old %') <> 2 THEN RAISE EXCEPTION 'failed replacement was not rolled back'; END IF;

  -- The same card twice is refused rather than letting one set overwrite the other.
  BEGIN
    PERFORM public.mcp_replace_card_questions(lesson, jsonb_build_array(
      jsonb_build_object('card_id',alpha,'card_revision',current_revision,'questions',good),
      jsonb_build_object('card_id',alpha,'card_revision',current_revision,'questions',good)));
    RAISE EXCEPTION 'duplicate card unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'duplicate card unexpectedly accepted' THEN RAISE; END IF;
  END;

  -- A good replacement: the stale ones go, the new ones are current, and a card
  -- that was not named keeps what it had.
  result := public.mcp_replace_card_questions(lesson, jsonb_build_array(jsonb_build_object('card_id',alpha,'card_revision',current_revision,'questions',good)));
  IF (result->>'cards_updated')::int <> 1 OR (result->>'questions_created')::int <> 2 THEN RAISE EXCEPTION 'replacement reported the wrong counts: %', result; END IF;
  IF EXISTS (SELECT 1 FROM public.questions WHERE term_id=alpha AND question_text LIKE 'Old %') THEN RAISE EXCEPTION 'stale questions survived replacement'; END IF;
  IF (SELECT count(*) FROM public.questions WHERE term_id=alpha AND source_revision=current_revision) <> 2 THEN RAISE EXCEPTION 'new questions are not at the current revision'; END IF;
  IF (SELECT count(*) FROM public.questions WHERE term_id=beta) <> 1 THEN RAISE EXCEPTION 'another card lost its questions'; END IF;

  -- Editing a card with its questions: a refused question leaves the card as it was.
  BEGIN
    PERFORM public.mcp_update_card_with_practice(lesson, beta, '{"definition":"the second letter"}', bad);
    RAISE EXCEPTION 'invalid edit unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'invalid edit unexpectedly accepted' THEN RAISE; END IF;
  END;
  IF (SELECT definition FROM public.terms WHERE id=beta) <> 'second' THEN RAISE EXCEPTION 'failed edit changed the card'; END IF;
  IF (SELECT count(*) FROM public.questions WHERE term_id=beta AND question_text='Beta keeps this') <> 1 THEN RAISE EXCEPTION 'failed edit removed questions'; END IF;

  -- A good edit: the card changes, its old questions go, and the new ones are
  -- written against the revision the edit produced, so they are not stale.
  result := public.mcp_update_card_with_practice(lesson, beta, '{"definition":"the second letter"}', good);
  IF (result->'card'->>'definition') <> 'the second letter' OR (result->>'questions_created')::int <> 2 THEN RAISE EXCEPTION 'edit reported the wrong result: %', result; END IF;
  IF EXISTS (SELECT 1 FROM public.questions WHERE term_id=beta AND question_text='Beta keeps this') THEN RAISE EXCEPTION 'old questions survived the edit'; END IF;
  IF (SELECT count(*) FROM public.questions q JOIN public.terms t ON t.id=q.term_id WHERE t.id=beta AND q.source_revision=t.content_revision) <> 2 THEN RAISE EXCEPTION 'questions saved with an edit are stale'; END IF;
END $$;

-- Another person can neither replace these questions nor edit the card.
RESET ROLE;
CREATE TABLE replace_test_ids AS
  SELECT l.id AS lesson, t.id AS card, t.content_revision AS revision
  FROM public.lessons l JOIN public.terms t ON t.lesson_id=l.id WHERE l.name='Replace test' AND t.term='alpha';
GRANT SELECT ON replace_test_ids TO authenticated;
SET ROLE authenticated;
SET request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
DO $$
DECLARE good jsonb := '[{"question_type":"fill_blank","question_text":"Intrusion","correct_answer":"bad"}]'::jsonb;
BEGIN
  BEGIN
    PERFORM public.mcp_replace_card_questions((SELECT lesson FROM replace_test_ids), jsonb_build_array(jsonb_build_object('card_id',(SELECT card FROM replace_test_ids),'card_revision',(SELECT revision FROM replace_test_ids),'questions',good)));
    RAISE EXCEPTION 'cross-user replacement unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'cross-user replacement unexpectedly accepted' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.mcp_update_card_with_practice((SELECT lesson FROM replace_test_ids), (SELECT card FROM replace_test_ids), '{"term":"intrusion"}', good);
    RAISE EXCEPTION 'cross-user edit unexpectedly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'cross-user edit unexpectedly accepted' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.questions WHERE term_id=(SELECT card FROM replace_test_ids)) <> 2 THEN RAISE EXCEPTION 'cross-user attempt changed the questions'; END IF;
  IF (SELECT term FROM public.terms WHERE id=(SELECT card FROM replace_test_ids)) <> 'alpha' THEN RAISE EXCEPTION 'cross-user attempt changed the card'; END IF;
END $$;
DROP TABLE replace_test_ids;
-- Later tests count what is in these tables, so leave them as they were found.
DELETE FROM public.lessons WHERE name='Replace test';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.terms WHERE term IN ('alpha','beta')) THEN RAISE EXCEPTION 'deleting the lesson left its cards'; END IF;
END $$;
SELECT 'MCP question replacement and card-with-practice tests passed' AS result;
