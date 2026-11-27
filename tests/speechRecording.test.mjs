import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  AUTO_LANGUAGE, AUTO_VOICES, DEFAULT_VOICE, listedVoice, nearestTableVoice, sha256Hex, SLOW_RATE, SPEECH_MAX_CHARS,
  SPEECH_VOICES, speechLanguage, speechPath, speechSsml, speechText, speechVoice, tableVoice, VOICES,
} from '../supabase/functions/_shared/speech.ts';

const real = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

// ── the name of a recording: the app and the function must spell it alike

test('the hash written out here is SHA-256', () => {
  const samples = [
    '', 'a', 'abc', 'ciao', 'Il conto, per favore.', 'Straße', '你好，世界', 'カタカナ', '한국어', 'مرحبا',
    'naïve café', '😀 emoji and 𝄞 clef', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64),
    'x'.repeat(65), 'é'.repeat(300), 'line\nbreak\ttab',
  ];
  for (const sample of samples) assert.equal(sha256Hex(sample), real(sample), JSON.stringify(sample.slice(0, 20)));
});

test('half of an emoji hashes as TextEncoder would encode it', () => {
  const lone = 'a\ud83db';
  assert.equal(sha256Hex(lone), createHash('sha256').update(new TextEncoder().encode(lone)).digest('hex'));
});

test('a recording is filed by language, voice, pace and the hash of its text', () => {
  assert.equal(speechPath('it-it', 'f1', 'natural', 'ciao'), `v1/it-it/f1/natural/${real('ciao')}.mp3`);
  const one = speechPath('it-it', 'f1', 'natural', 'ciao');
  assert.notEqual(one, speechPath('it-it', 'f1', 'slow', 'ciao'));
  assert.notEqual(one, speechPath('it-it', 'm2', 'natural', 'ciao'));
  assert.notEqual(one, speechPath('pt-br', 'f1', 'natural', 'ciao'));
  assert.match(speechPath('auto', 'm1', 'slow', '../../etc'), /^v1\/auto\/m1\/slow\/[0-9a-f]{64}\.mp3$/);
});

test('a choice of voice is one of four, or the default', () => {
  for (const voice of SPEECH_VOICES) assert.equal(speechVoice(voice), voice);
  for (const other of ['', 'f3', 'F1', '../x', null, undefined, 2, {}]) assert.equal(speechVoice(other), DEFAULT_VOICE);
});

// ── what counts as a language

test('a language code is spelled one way, however the card wrote it', () => {
  assert.equal(speechLanguage('de-DE'), 'de-de');
  assert.equal(speechLanguage(' it_IT '), 'it-it');
  assert.equal(speechLanguage('zh-Hans-CN'), 'zh-hans-cn');
  assert.equal(speechLanguage('fil'), 'fil');
});

test('a card that names no language is left to the voice to work out', () => {
  for (const none of ['', '   ', null, undefined]) assert.equal(speechLanguage(none), AUTO_LANGUAGE);
  // And said by name, which is how the app says it to the function. Refusing
  // that sent every such card to the phone's own voice.
  assert.equal(speechLanguage(AUTO_LANGUAGE), AUTO_LANGUAGE);
  assert.equal(speechLanguage(' Auto '), AUTO_LANGUAGE);
});

test('something that is not a language code is refused, not put in a path', () => {
  for (const bad of ['Italian (Italy)', '../x', 'en-US"/>', 'e', 'en-', 'en--us', 'en/us', 'a-b-c-d-e']) {
    assert.equal(speechLanguage(bad), null, bad);
  }
});

test('a card is said; an essay is not', () => {
  assert.equal(speechText('  ciao  '), 'ciao');
  assert.equal(speechText(''), null);
  assert.equal(speechText('   '), null);
  assert.equal(speechText(null), null);
  assert.equal(speechText('x'.repeat(SPEECH_MAX_CHARS)), 'x'.repeat(SPEECH_MAX_CHARS));
  assert.equal(speechText('x'.repeat(SPEECH_MAX_CHARS + 1)), null);
});

// ── which voice

test('a locale gets its own speakers, and a bare language its home', () => {
  assert.deepEqual(tableVoice('de-de', 'f1'), { voice: 'de-DE-KatjaNeural', locale: 'de-DE' });
  assert.deepEqual(tableVoice('de-de', 'f2'), { voice: 'de-DE-AmalaNeural', locale: 'de-DE' });
  assert.deepEqual(tableVoice('de-de', 'm1'), { voice: 'de-DE-ConradNeural', locale: 'de-DE' });
  assert.deepEqual(tableVoice('de-de', 'm2'), { voice: 'de-DE-KillianNeural', locale: 'de-DE' });
  assert.deepEqual(tableVoice('it', 'm1'), { voice: 'it-IT-DiegoNeural', locale: 'it-IT' });
  assert.deepEqual(tableVoice('en', 'f1'), { voice: 'en-US-JennyNeural', locale: 'en-US' });
  assert.deepEqual(tableVoice('zh', 'f1'), { voice: 'zh-CN-XiaoxiaoNeural', locale: 'zh-CN' });
  assert.deepEqual(tableVoice('zh-hant', 'f1'), { voice: 'zh-TW-HsiaoChenNeural', locale: 'zh-TW' });
});

test('what the table cannot answer exactly is a question for the service, not a guess', () => {
  // Spain's voice is not Argentina's; the service may well have Argentina's.
  assert.equal(tableVoice('es-ar', 'f1'), null);
  assert.equal(tableVoice('sw', 'f1'), null);
  // The table names one man for Dutch. That is not a claim that there is one.
  assert.equal(tableVoice('nl-nl', 'm2'), null);
});

test('when the service cannot be asked, the nearest the table has will do', () => {
  assert.deepEqual(nearestTableVoice('nl-nl', 'm2'), { voice: 'nl-NL-MaartenNeural', locale: 'nl-NL' });
  assert.deepEqual(nearestTableVoice('es-ar', 'm1'), { voice: 'es-ES-AlvaroNeural', locale: 'es-ES' });
  assert.equal(nearestTableVoice('sw-ke', 'f1'), null);
  assert.deepEqual(nearestTableVoice(AUTO_LANGUAGE, 'm2'), { voice: AUTO_VOICES.m1, locale: null });
});

test('no language at all gets a voice that works it out, of the kind chosen', () => {
  for (const voice of SPEECH_VOICES) assert.deepEqual(tableVoice(AUTO_LANGUAGE, voice), { voice: AUTO_VOICES[voice], locale: null });
  assert.equal(new Set(Object.values(AUTO_VOICES)).size, 4);
});

test('every locale in the table has a woman and a man, filed under its own name', () => {
  for (const [key, cast] of Object.entries(VOICES)) {
    assert.equal(speechLanguage(key), key, key);
    assert.ok(cast.f.length >= 1 && cast.m.length >= 1, key);
    assert.equal(new Set([...cast.f, ...cast.m]).size, cast.f.length + cast.m.length, `${key} names someone twice`);
    assert.ok(tableVoice(key, 'f1').voice.toLowerCase().startsWith(`${key}-`), key);
  }
});

const v = (ShortName, Gender, over = {}) => ({ ShortName, Locale: ShortName.split('-').slice(0, 2).join('-'), Gender, VoiceType: 'Neural', Status: 'GA', ...over });
const LISTED = [
  v('es-AR-ElenaNeural', 'Female'), v('es-AR-TomasNeural', 'Male'),
  v('es-ES-ElviraNeural', 'Female'), v('es-ES-AlvaroNeural', 'Male'),
  v('sw-KE-ZuriNeural', 'Female'), v('sw-KE-RafikiNeural', 'Male'),
  v('sw-TZ-PreviewNeural', 'Female', { Status: 'Preview' }),
  v('de-DE-Seraphina:DragonHDLatestNeural', 'Female'),
  v('de-DE-SeraphinaMultilingualNeural', 'Female'),
  // In the order the service might send them: by name, a child first.
  v('de-DE-AmalaNeural', 'Female'), v('de-DE-BerndNeural', 'Male'), v('de-DE-ConradNeural', 'Male'),
  v('de-DE-GiselaNeural', 'Female'), v('de-DE-KatjaNeural', 'Female'), v('de-DE-KillianNeural', 'Male'),
  v('nl-NL-ColetteNeural', 'Female'), v('nl-NL-FennaNeural', 'Female'), v('nl-NL-MaartenNeural', 'Male'),
  v('cy-GB-NiaNeural', 'Female'),
  v('en-US-AvaMultilingualNeural', 'Female'), v('en-US-EmmaMultilingualNeural', 'Female'),
  v('en-US-AndrewMultilingualNeural', 'Male'), v('en-US-BrianMultilingualNeural', 'Male'),
  v('en-US-JennyNeural', 'Female'),
  { Locale: 'xx-XX' },
];
const who = (language, voice, refused) => listedVoice(language, voice, LISTED, refused)?.voice ?? null;

test('the service is asked for the locale first, then for the language', () => {
  assert.deepEqual(listedVoice('es-ar', 'f1', LISTED), { voice: 'es-AR-ElenaNeural', locale: 'es-AR' });
  assert.equal(who('es-ar', 'm1'), 'es-AR-TomasNeural');
  // No Colombia here: Spain is the language's home, and nearer than list order.
  assert.equal(who('es-co', 'f1'), 'es-ES-ElviraNeural');
  assert.equal(who('sw', 'f1'), 'sw-KE-ZuriNeural');
  assert.equal(who('xh', 'f1'), null);
});

test('the same choice keeps meaning the same person: the table first, then by name', () => {
  assert.equal(who('de-de', 'f1'), 'de-DE-KatjaNeural');
  assert.equal(who('de-de', 'f2'), 'de-DE-AmalaNeural');
  assert.equal(who('de-de', 'm1'), 'de-DE-ConradNeural');
  assert.equal(who('de-de', 'm2'), 'de-DE-KillianNeural');
});

test('a language with fewer than two of a kind gives the one it has', () => {
  assert.equal(who('nl-nl', 'm2'), 'nl-NL-MaartenNeural');
  assert.equal(who('sw-ke', 'f2'), 'sw-KE-ZuriNeural');
  // And one with none of a kind at all still says the word.
  assert.equal(who('cy-gb', 'm1'), 'cy-GB-NiaNeural');
});

test('previews, the dearer HD voices and the multilingual ones are passed over', () => {
  assert.equal(who('sw-tz', 'f1'), 'sw-KE-ZuriNeural');
  for (const voice of SPEECH_VOICES) assert.ok(!/HD|Multilingual/.test(who('de-de', voice)));
});

test('a voice the service has just refused is not offered again', () => {
  assert.equal(who('de-de', 'f1', ['de-DE-KatjaNeural']), 'de-DE-AmalaNeural');
  assert.equal(who('de-de', 'm2', ['de-DE-KillianNeural']), 'de-DE-BerndNeural');
  assert.equal(who('nl-nl', 'm1', ['nl-NL-MaartenNeural']), 'nl-NL-FennaNeural');
});

test('no language named: the list is asked for one that works it out', () => {
  assert.deepEqual(listedVoice(AUTO_LANGUAGE, 'f2', LISTED), { voice: AUTO_VOICES.f2, locale: null });
  assert.equal(who(AUTO_LANGUAGE, 'm1', [AUTO_VOICES.m1]), AUTO_VOICES.m2);
  assert.ok(!who(AUTO_LANGUAGE, 'f1').includes('Jenny'));
});

// ── what is sent

test('a card is text, whatever it contains', () => {
  const sent = speechSsml(`</voice><voice name="x">R&D 'quoted' <b>`, { voice: 'en-US-JennyNeural', locale: 'en-US' }, 'natural');
  assert.equal(sent.match(/<voice /g).length, 1);
  assert.ok(sent.includes('&lt;/voice&gt;&lt;voice name=&quot;x&quot;&gt;R&amp;D &apos;quoted&apos; &lt;b&gt;'));
  assert.ok(sent.startsWith('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><voice name="en-US-JennyNeural">'));
  assert.ok(sent.endsWith('</voice></speak>'));
});

test('slow is asked of the voice, not done to the recording', () => {
  const chosen = { voice: 'it-IT-ElsaNeural', locale: 'it-IT' };
  assert.ok(!speechSsml('ciao', chosen, 'natural').includes('prosody'));
  assert.ok(speechSsml('ciao', chosen, 'slow').includes(`<prosody rate="${SLOW_RATE}">ciao</prosody>`));
});

// ── how many are offered

import { voiceChoices } from '../supabase/functions/_shared/speech.ts';

test('a language is offered at most four voices, however many the service has', () => {
  const many = [
    ...['Amala', 'Gisela', 'Katja', 'Louisa', 'Maja', 'Tanja'].map((name) => v(`de-DE-${name}Neural`, 'Female')),
    ...['Bernd', 'Conrad', 'Killian', 'Klaus', 'Ralf'].map((name) => v(`de-DE-${name}Neural`, 'Male')),
  ];
  assert.deepEqual(voiceChoices('de-de', many), ['f1', 'f2', 'm1', 'm2']);
  assert.deepEqual(voiceChoices('de', many), ['f1', 'f2', 'm1', 'm2']);
});

test('and fewer where it has fewer: nobody is offered the same person twice', () => {
  // One woman and one man: two names, not four.
  assert.deepEqual(voiceChoices('sw-ke', LISTED), ['f1', 'm1']);
  // Two women, one man.
  assert.deepEqual(voiceChoices('nl-nl', LISTED), ['f1', 'f2', 'm1']);
  // One woman, nobody else: nothing to choose between, but she is still there.
  assert.deepEqual(voiceChoices('cy-gb', LISTED), ['f1']);
  // Not spoken at all.
  assert.deepEqual(voiceChoices('xh', LISTED), []);
});

test('every offered choice is answered by a different person', () => {
  for (const language of ['de-de', 'nl-nl', 'sw-ke', 'es-ar', 'cy-gb', AUTO_LANGUAGE]) {
    const offered = voiceChoices(language, LISTED);
    const people = offered.map((voice) => listedVoice(language, voice, LISTED).voice);
    assert.equal(new Set(people).size, offered.length, `${language}: ${people.join(', ')}`);
  }
});

test('a card that names no language is offered all four', () => {
  assert.deepEqual(voiceChoices(AUTO_LANGUAGE, LISTED), SPEECH_VOICES);
  assert.deepEqual(voiceChoices(AUTO_LANGUAGE, null), SPEECH_VOICES);
});

test('when the service cannot be asked, the table answers as far as it knows', () => {
  assert.deepEqual(voiceChoices('de-de', null), ['f1', 'f2', 'm1', 'm2']);
  assert.deepEqual(voiceChoices('nl', null), ['f1', 'f2', 'm1']);
  assert.deepEqual(voiceChoices('ar-sa', null), ['f1', 'm1']);
  // A language the table has never heard of: all four, and the choice falls
  // back when it is spoken, rather than taking the choice away on a guess.
  assert.deepEqual(voiceChoices('sw', null), SPEECH_VOICES);
});

// ── the name that is lit, and the language of a lesson

import { shownVoice } from '../supabase/functions/_shared/speech.ts';
import { mainLanguage } from '../lib/languageCard.ts';

test('the name lit is the voice heard, in a language that lacks the one chosen', () => {
  assert.equal(shownVoice('m2', ['f1', 'f2', 'm1', 'm2']), 'm2');
  // No second man: the first answers for him, as he does when a card is read.
  assert.equal(shownVoice('m2', ['f1', 'f2', 'm1']), 'm1');
  assert.equal(shownVoice('f2', ['f1', 'm1']), 'f1');
  // No man at all.
  assert.equal(shownVoice('m1', ['f1', 'f2']), 'f1');
  assert.equal(shownVoice('f1', []), undefined);
  for (const language of ['de-de', 'nl-nl', 'sw-ke', 'cy-gb']) {
    const offered = voiceChoices(language, LISTED);
    for (const stored of SPEECH_VOICES) {
      const lit = shownVoice(stored, offered);
      assert.equal(listedVoice(language, lit, LISTED).voice, listedVoice(language, stored, LISTED).voice, `${language} ${stored}`);
    }
  }
});

test('a lesson is in the language most of its cards are in', () => {
  const card = (code) => ({ language_data: code === undefined ? null : { language_code: code } });
  assert.equal(mainLanguage([card('de-DE'), card('de-DE'), card('it-IT')]), 'de-DE');
  assert.equal(mainLanguage([card('it-IT'), card(''), card(undefined), card('it-IT'), card('de-DE')]), 'it-IT');
  // A tie goes to the one that comes first.
  assert.equal(mainLanguage([card('ar-SA'), card('de-DE')]), 'ar-SA');
  // Cards that do not say are not a language.
  assert.equal(mainLanguage([card(''), card(undefined), {}]), undefined);
  assert.equal(mainLanguage([]), undefined);
});
