// Supabase Edge Function - Record a card's word in a neural voice
// Deno environment
//
// The app says a card out loud with the phone's own voice, which is fine in
// English and poor in most other languages. This makes a recording instead
// (Azure Speech), once per word and language, and keeps it in the `speech`
// bucket where every signed-in app can read it.
//
// The app looks in the bucket first and only comes here when the recording is
// not there, so this is asked once per word for everybody, not once per play.
// It replies with where the recording is; the app fetches it from storage.
//
// Nothing here is needed for a card to be heard. Any refusal — no key set, no
// voice for the language, the month's free characters used up — and the app
// says the word with the phone's voice, as it did before this existed.

import { ALLOWANCES } from '../_shared/aiGate.ts';
import { corsHeaders, json, meter, openGate, type Meter } from '../_shared/aiGateStore.ts';
import {
  listedVoice, nearestTableVoice, SPEECH_PACES, speechLanguage, speechPath, speechSsml, speechText, speechVoice,
  tableVoice, voiceChoices, type ChosenVoice, type ListedVoice, type SpeechPace,
} from '../_shared/speech.ts';

const BUCKET = 'speech';
/** Small, and clear enough for a single word through a phone speaker. */
const FORMAT = 'audio-24khz-48kbitrate-mono-mp3';

type Azure = { key: string; host: string };

function azure(): Azure | null {
  const key = Deno.env.get('AZURE_SPEECH_KEY');
  const region = Deno.env.get('AZURE_SPEECH_REGION');
  return key && region && /^[a-z0-9]+$/.test(region) ? { key, host: `https://${region}.tts.speech.microsoft.com` } : null;
}

/** The service's voices, read at most once per running instance and only when
 *  the table (speech.ts) has no answer. Null when it could not be read. */
let voiceList: Promise<ListedVoice[] | null> | null = null;
function voices(service: Azure): Promise<ListedVoice[] | null> {
  voiceList ??= (async () => {
    try {
      const response = await fetch(`${service.host}/cognitiveservices/voices/list`, {
        headers: { 'Ocp-Apim-Subscription-Key': service.key },
      });
      const list = response.ok ? await response.json() : null;
      return Array.isArray(list) ? list as ListedVoice[] : null;
    } catch { return null; }
  })().then((list) => { if (!list) voiceList = null; return list; });
  return voiceList;
}

type Said = { ok: true; audio: Uint8Array } | { ok: false; status: number };

async function say(service: Azure, text: string, chosen: ChosenVoice, pace: SpeechPace): Promise<Said> {
  const response = await fetch(`${service.host}/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': service.key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': FORMAT,
      'User-Agent': 'memq-speak',
    },
    body: speechSsml(text, chosen, pace),
  });
  if (!response.ok) { await response.body?.cancel(); return { ok: false, status: response.status }; }
  const audio = new Uint8Array(await response.arrayBuffer());
  // An empty body with a 200 is what an utterance of nothing but punctuation gets.
  return audio.byteLength > 0 ? { ok: true, audio } : { ok: false, status: 422 };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let tab: Meter | null = null;
  try {
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;

    /* The other question this answers: which of the four voices a language
     * has. Asked when a lesson's voice is chosen, so that a language with one
     * woman and one man is offered two names and not four. It records nothing
     * and counts against nothing — but it is still only for a signed-in app. */
    if (typeof body?.voices === 'string') {
      const asked = speechLanguage(body.voices);
      if (!asked) return json({ error: 'A language code is required.', code: 'bad_request' }, 400);
      const door = await openGate(req, ALLOWANCES.speech);
      if (!door.ok) return door.response;
      const service = azure();
      if (!service) return json({ error: 'Speech is not set up.', code: 'speech_off' }, 503);
      return json({ language: asked, voices: voiceChoices(asked, await voices(service)) });
    }

    const text = speechText(typeof body?.text === 'string' ? body.text : null);
    const language = speechLanguage(typeof body?.language === 'string' ? body.language : null);
    const pace = SPEECH_PACES.find((item) => item === body?.pace) ?? 'natural';
    // Which of the four voices the person chose in settings (speech.ts).
    const voice = speechVoice(body?.voice);
    if (!text || !language) return json({ error: 'text and a language code are required, within limits.', code: 'bad_request' }, 400);

    /* Signed-in app sessions only, and a ceiling on how many new recordings a
     * day (aiGate.ts). Before the key is looked at, so that an anonymous caller
     * learns nothing about how this is set up. */
    const door = await openGate(req, ALLOWANCES.speech);
    if (!door.ok) return door.response;
    if (!door.service) return json({ error: 'Not configured', code: 'speech_off' }, 503);

    const service = azure();
    if (!service) return json({ error: 'Speech is not set up.', code: 'speech_off' }, 503);

    const path = speechPath(language, voice, pace, text);
    const bucket = door.service.storage.from(BUCKET);

    // Somebody else asked for the same word between the app looking and asking.
    const { data: there } = await bucket.exists(path);
    if (there) return json({ path });

    tab = meter(door.admission.gate);

    let chosen = tableVoice(language, voice);
    let said: Said | null = chosen ? await say(service, text, chosen, pace) : null;
    // The table has no answer for this choice, or the service did not know the
    // voice it names (they are retired now and then): ask the service what it
    // has. Its list always has an answer if it speaks the language at all.
    if (!said || (!said.ok && (said.status === 400 || said.status === 404))) {
      const refused = chosen ? [chosen.voice] : [];
      const listed = await voices(service);
      const other = listed
        ? listedVoice(language, voice, listed, refused)
        // The list could not be read: the nearest the table has, if that is not
        // the one just refused.
        : [nearestTableVoice(language, voice)].find((near) => near && !refused.includes(near.voice)) ?? null;
      if (other) { chosen = other; said = await say(service, text, other, pace); }
    }

    if (!said) return json({ error: 'No voice for this language.', code: 'no_voice' }, 422);
    if (!said.ok) {
      console.error('speak: the service refused', said.status, language);
      // 429 is the month's free characters gone, or too many at once. Either
      // way it is "not now", and the app stops asking for a while.
      // 401 and 403 are the key or the region being wrong: nothing about this
      // word, and nothing the next word will fare better with. The same answer
      // as no key at all, so the app stops asking until it is next opened.
      if (said.status === 401 || said.status === 403) {
        return json({ error: 'Speech is not set up.', code: 'speech_off' }, 503);
      }
      const busy = said.status === 429 || said.status >= 500;
      // Anything else is about this one text (nothing in it to pronounce), not
      // about the language: the app must not stop asking for the language.
      return json({ error: 'Speech is unavailable.', code: busy ? 'speech_busy' : 'unsayable' }, busy ? 503 : 422);
    }

    const { error } = await bucket.upload(path, said.audio, {
      contentType: 'audio/mpeg',
      // A recording never changes: the path is its text.
      cacheControl: '31536000',
      upsert: true,
    });
    if (error) throw error;

    tab.add(chosen!.voice, { prompt: 0, cached: 0, completion: 0 });
    tab.done();
    return json({ path });
  } catch (error) {
    tab?.failed();
    console.error('Error recording speech:', error);
    return json({ error: 'Internal server error' }, 500);
  }
});
