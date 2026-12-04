import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * Lesson cover pictures: reading them back, and storing one the person cropped.
 *
 * The bucket is private, so a picture is read through a signed link made for its
 * owner. A cover is drawn in many places at once — a list of lessons draws every
 * one — so each picture is asked for once and remembered, not once per drawing.
 */
const BUCKET = 'lesson-covers';
const SIGNED_FOR_SECONDS = 60 * 60;
/** Re-sign a little before the link runs out, rather than draw a broken one. */
const KEEP_FOR_MS = 50 * 60 * 1000;
const SVG_MAX_CHARS = 100_000;

export type CoverPicture = { kind: 'image'; uri: string } | { kind: 'svg'; xml: string };
const remembered = new Map<string, { until: number; picture: Promise<CoverPicture | null> }>();

async function load(path: string): Promise<CoverPicture | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_FOR_SECONDS);
  if (error || !data?.signedUrl) return null;
  if (!path.endsWith('.svg')) return { kind: 'image', uri: data.signedUrl };
  // Drawn by react-native-svg, which runs nothing; and the server rebuilt it from
  // shapes alone before it was stored (supabase/functions/_shared/coverImage.ts).
  const response = await fetch(data.signedUrl);
  if (!response.ok) return null;
  const xml = await response.text();
  return xml.length <= SVG_MAX_CHARS && xml.trimStart().startsWith('<svg') ? { kind: 'svg', xml } : null;
}

export function coverPicture(path: string): Promise<CoverPicture | null> {
  const kept = remembered.get(path);
  if (kept && kept.until > Date.now()) return kept.picture;
  const picture = load(path).catch(() => null);
  remembered.set(path, { until: Date.now() + KEEP_FOR_MS, picture });
  // A failure is not remembered for long: the next drawing may try again.
  void picture.then((found) => { if (!found) remembered.delete(path); });
  return picture;
}

/** The picture at `path`, or null while it loads or if it cannot be read — the
 *  caller draws the colour-and-symbol cover meanwhile. */
export function useCoverPicture(path: string | null): CoverPicture | null {
  const [picture, setPicture] = useState<CoverPicture | null>(null);
  useEffect(() => {
    let live = true;
    setPicture(null);
    if (path) void coverPicture(path).then((found) => { if (live) setPicture(found); });
    return () => { live = false; };
  }, [path]);
  return picture;
}

/** Not cryptographic: a name for a file in the person's own folder, in the shape
 *  the database accepts (lessons_cover_image_is_own). */
function fileId(): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Stores a cropped JPEG as a cover for the lesson, and returns where it is. The
 *  copy on the device is remembered as the picture, so it shows at once. */
export async function storeCoverPicture(userId: string, lessonId: string, localUri: string): Promise<string> {
  const bytes = await (await fetch(localUri)).arrayBuffer();
  if (!bytes.byteLength) throw new Error('That photo could not be read.');
  const path = `${userId}/${lessonId}/${fileId()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error('The cover could not be uploaded. Try again.');
  remembered.set(path, { until: Date.now() + KEEP_FOR_MS, picture: Promise.resolve({ kind: 'image', uri: localUri }) });
  return path;
}

/** A picture that is no longer anyone's cover. Best effort: a leftover file is
 *  only space, and the person's save has already happened. */
export function forgetCoverPicture(path: string): void {
  remembered.delete(path);
  void supabase.storage.from(BUCKET).remove([path]).then(() => {}, () => {});
}
