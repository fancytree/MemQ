-- Recordings of cards' words in a neural voice (functions/speak).
--
-- One file per word, language and pace, named by the hash of its text
-- (functions/_shared/speech.ts), and shared: the first person to meet a word
-- has it recorded, and everyone after plays the same file.
--
-- Not a public bucket. A path gives away nothing — it is a hash, and what it
-- leads to is the sound of text the asker already had — but an example
-- sentence is still something a person wrote, and "anyone signed in to the
-- app" is the audience it was recorded for. Same reasoning as the pdfs bucket
-- (20261117215047), with a wider reader because the files are shared.
--
-- Reads: any signed-in user. Writes: nobody but the service role, which is
-- what the function uploads with; it bypasses RLS, so there is no insert
-- policy at all, and an app session cannot put a file here.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('speech', 'speech', false, 1048576, array['audio/mpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Signed-in users can play recordings" on storage.objects;
create policy "Signed-in users can play recordings"
on storage.objects
for select
to authenticated
using (bucket_id = 'speech');
