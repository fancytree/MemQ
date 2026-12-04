-- A lesson's cover can now be a picture, made by the person's own AI (an image it
-- generated, an image another of its tools made, or an SVG it drew) and saved
-- through MemQ's MCP tools.
--
-- The picture is named in the column the cover already lives in, so an older app
-- that does not know pictures reads it as an unknown style and draws the
-- colour-and-symbol cover it would draw for no style at all, rather than breaking:
--   v1:<palette>:<symbol>                         a colour and a symbol, as before
--   v2:image:<owner id>/<lesson id>/<name>.<ext>  a picture in the lesson-covers bucket
COMMENT ON COLUMN public.lessons.cover_style IS
  'Lesson cover: v1:<palette>:<symbol>, or v2:image:<path> for a picture in the lesson-covers bucket.';

-- A picture is only ever one of the owner's own, in the lesson's own folder: a
-- cover cannot be pointed at someone else's file. NOT VALID because older rows
-- were written before this rule and hold only v1 styles or nothing.
ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_cover_image_is_own;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_cover_image_is_own CHECK (
  cover_style IS NULL OR cover_style NOT LIKE 'v2:%'
  OR cover_style ~ ('^v2:image:' || user_id::text || '/' || id::text || '/[0-9a-f-]{36}\.(png|jpg|webp|svg)$')
) NOT VALID;

-- Private: covers are read through signed URLs by their owner, never served
-- publicly (see 20261117215047 for why public buckets serve everything).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('lesson-covers', 'lesson-covers', false, 2097152,
        ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS "Owners add their lesson covers" ON storage.objects;
CREATE POLICY "Owners add their lesson covers" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'lesson-covers' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Owners read their lesson covers" ON storage.objects;
CREATE POLICY "Owners read their lesson covers" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'lesson-covers' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Owners remove their lesson covers" ON storage.objects;
CREATE POLICY "Owners remove their lesson covers" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'lesson-covers' AND (storage.foldername(name))[1] = auth.uid()::text);

-- The colours and symbols an AI may choose when it makes a lesson: the app's whole
-- set (lib/lessonCover.ts, theme/colors.ts). This list had stayed at the first six
-- colours and seven icons when the app gained more.
CREATE OR REPLACE FUNCTION public.mcp_create_lesson(
  p_name text, p_description text, p_learning_mode text, p_cards jsonb,
  p_deadline timestamptz DEFAULT NULL, p_cover_style text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lesson public.lessons%ROWTYPE;
  v_cards jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 160
    OR p_learning_mode IS NULL OR p_learning_mode NOT IN ('knowledge', 'language')
    OR (p_description IS NOT NULL AND length(p_description) > 2000)
    OR (p_cover_style IS NOT NULL AND p_cover_style !~ '^v1:(lime|lavender|peach|sky|mint|rose|butter|blue|teal|plum|clay|stone):(book-open|layers|code|briefcase|star|zap|music|flask|palette|heart|leaf|calculator|clock|sparkle|globe|EN|IT|ES|FR|DE|中文|日本語)$')
    OR p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' THEN
    RAISE EXCEPTION 'Invalid lesson data';
  END IF;
  IF jsonb_array_length(p_cards) > 100 THEN RAISE EXCEPTION 'Too many cards'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_cards) AS c
    WHERE jsonb_typeof(c) <> 'object'
      OR jsonb_typeof(c->'term') IS DISTINCT FROM 'string'
      OR jsonb_typeof(c->'definition') IS DISTINCT FROM 'string'
      OR length(trim(c->>'term')) NOT BETWEEN 1 AND 300
      OR length(trim(c->>'definition')) NOT BETWEEN 1 AND 4000
      OR length(coalesce(c->>'explanation', '')) > 4000
      OR (c->'language_data' IS NOT NULL AND c->'language_data' <> 'null'::jsonb AND jsonb_typeof(c->'language_data') <> 'object')
      OR (p_learning_mode = 'knowledge' AND c->'language_data' IS NOT NULL AND c->'language_data' <> 'null'::jsonb)
  ) THEN RAISE EXCEPTION 'Invalid card data'; END IF;
  INSERT INTO public.lessons (user_id, name, description, learning_mode, deadline, cover_style)
    VALUES (auth.uid(), trim(p_name), nullif(trim(p_description), ''), p_learning_mode, p_deadline, p_cover_style)
    RETURNING * INTO v_lesson;
  WITH inserted AS (INSERT INTO public.terms (lesson_id, term, definition, explanation, language_data)
    SELECT v_lesson.id, trim(c->>'term'), trim(c->>'definition'),
      nullif(trim(c->>'explanation'), ''),
      CASE WHEN p_learning_mode = 'language' THEN nullif(c->'language_data', 'null'::jsonb) ELSE NULL END
    FROM jsonb_array_elements(p_cards) AS c RETURNING id, term, content_revision)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'term', term, 'content_revision', content_revision)), '[]'::jsonb) INTO v_cards FROM inserted;
  RETURN jsonb_build_object('id', v_lesson.id, 'name', v_lesson.name, 'learning_mode', v_lesson.learning_mode, 'cards_created', jsonb_array_length(v_cards), 'cards', v_cards);
END;
$$;
REVOKE ALL ON FUNCTION public.mcp_create_lesson(text, text, text, jsonb, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_create_lesson(text, text, text, jsonb, timestamptz, text) TO authenticated;
