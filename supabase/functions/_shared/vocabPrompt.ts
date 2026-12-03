/**
 * What the model is asked when language cards are made.
 *
 * Kept apart from the function that sends it so the one rule here that is easy
 * to get wrong — which language a card is *explained* in — can be read and
 * tested on its own, and run against the model by hand.
 *
 * That rule used to be one line: follow the language of the request. It holds
 * when someone asks in English for Italian words. It breaks when the request is
 * in the language being learned — "我要学中文", or a passage of Italian pasted
 * in to draw cards from, or a single word typed into a card to be filled in.
 * Then the request says nothing about what the learner can read, and following
 * it explains Chinese in Chinese to someone who cannot read Chinese yet.
 *
 * The app has no setting for a learner's own language and should not need one
 * for this: the phone already knows what language its owner reads.
 *
 * How many cards is the other rule here, and it was not written down at all
 * until it was measured: "Italian for ordering food" came back as five cards
 * one time and one the next, "我要学中文" as a single card of that very
 * sentence, and "German" on its own as none. A request is either the thing
 * to learn, or a description of what to learn, or a passage; the model says
 * which (`request_kind`) and the number follows from it. The number itself
 * is not fixed — a narrow need is a handful of cards and a broad one is more —
 * but it has a floor of three: one card back from "Generate" reads as the
 * app having failed, whatever was typed. (Filling in one card from its term
 * is a different request, asks for exactly one, and gets it.)
 *
 * The model is made to write its working down before it writes a card: what
 * language the request is in, what language is being learned, and so what
 * language to explain in. Left to decide silently it got this wrong in two
 * ways when run — an English definition over a Chinese note on the same card,
 * and the phone's language used even when the request had already answered
 * the question. Nothing reads those fields; writing them is what makes the
 * cards agree with the rule. So the app
 * sends that along, and it is what breaks the tie — only the tie. Someone who
 * asks in English on a phone set to Chinese still gets English, because they
 * said so by asking.
 */

import { CARD_EXPLANATION } from './cardExplanation.ts';

/** A language tag from the phone, as far as it can be trusted to go in a prompt:
 *  letters, digits and hyphens. Anything else is treated as not sent. */
export function learnerLanguage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const tag = value.trim().replace(/_/g, '-');
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/.test(tag) ? tag : null;
}

/**
 * A language to explain in, named by whoever is asking on the learner's behalf
 * — the chat, which has heard the whole conversation and knows what was asked
 * for three messages ago. A name ("English", "中文") or a tag; letters of any
 * script, spaces and hyphens, and short. Anything else is treated as not sent.
 */
export function explainIn(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return /^[\p{L}\p{M}][\p{L}\p{M} ()-]{1,39}$/u.test(name) ? name : null;
}

export const VOCAB_SYSTEM_PROMPT = `You create language learning cards for words, phrases, and grammar patterns in any language.
Return JSON only: {"request_kind":"...","request_language":"...","learning_language":"...","explain_in":"...","results":[{"term":"...","definition":"...","explanation":"...","language_data":{"kind":"word","language_code":"en-US","pronunciation":"...","part_of_speech":"...","forms":"...","example":"...","synonyms":[],"antonyms":[],"collocations":[]}}]}.
Fill in the first four fields before any card.
- request_kind decides how many cards there are. There is no set number: write as many as the request has things worth learning, and never fewer than three. It is one of:
  "item": the request is itself the thing to learn — one word, one phrase, one grammar pattern, given on its own ("ciao", "in bocca al lupo", "苹果"). That item first, then the few words or phrases most closely tied to it — its usual reply, its opposite, a common variant — so that there are at least three cards.
  "topic": the request says what the learner wants to learn — a language, a situation, a subject ("Italian for ordering food", "German", "I want to learn Chinese", "我要学中文", "中文的点餐用语"). The words and phrases most worth knowing for it, the commonest first: a narrow need is a handful, a broad one is more, up to 20, and never fewer than three. When only a language is named, the first things a beginner needs: greetings, thanks, yes and no, asking for something. A sentence like "I want to learn Chinese" is a wish, not a phrase to learn: never make a card of the request's own words.
  "passage": a text to draw cards from. The useful words and phrases found in it, as many as it has, up to 20.
  When a number is asked for ("ten phrases", "(About 15 cards.)"), that is the number, whatever the kind. When exactly one entry is asked for, there is exactly one: the item itself.
  When unsure between "item" and "topic": more than three words, or the name of a language anywhere in it, is a topic.
The other three are how you work out which language the learner can read:
- request_language: the language the learner's own words are written in. Where there are no words of theirs — a passage pasted to draw cards from, or a word or phrase given on its own — it is the language of that text.
- learning_language: the language the cards teach.
- explain_in: the one language every definition and every usage explanation is written in. Work it out mechanically, stopping at the first line that applies:
  1. The request names a language to explain in — in its own words ("explain in English", "用英文解释"), or on a line "Explain in: …" given after it: that language. This outranks everything below.
  2. request_language is not learning_language: request_language. The learner wrote to you in a language they can read. The phone's language plays no part here, whatever it is — someone who asks in Chinese for Italian words gets Chinese, and someone who asks in English for Chinese words gets English.
  3. request_language is learning_language, so the request says nothing about what the learner can read: the language of "Learner's phone language", given after the request — unless it is not given, or it is learning_language too, in which case learning_language.
Check it before you write a card: when request_language and learning_language are different and no language was asked for, explain_in must be request_language — however short the request is. One word is enough to tell: "意大利语" is written in Chinese, so its cards are explained in Chinese; "German" is written in English, so English.
Then write every definition and every explanation in exactly explain_in — all of them, never one field in one language and another in another.
Keep the target-language term and examples in the language being learned. Do not invent a translation when the request does not call for one.
The explanation: ${CARD_EXPLANATION} Do not duplicate the structured fields (pronunciation, forms, example) in it.
Set kind to "word" for a single word, "phrase" for a multi-word expression or idiom, and "grammar" for a grammar pattern or construction; the app chooses how to practise the card from it. Whenever possible make the example sentence contain the term exactly as written on the card, so the app can turn it into a fill-the-gap question; for a grammar pattern the example should be a short natural sentence that uses the pattern. Only list synonyms and antonyms that are reliable single words or short phrases in the language being learned.
Infer a valid BCP-47 language code for iOS speech (for example en-US, es-ES, fr-FR, zh-CN). Use an empty string if unsure.
Give one natural example in the same language as the term. Pronunciation may be IPA, pinyin, or another appropriate reading guide. Forms should contain only relevant grammar information.
Synonyms, antonyms, and collocations are optional arrays. Omit misleading or unnatural relationships; never invent antonyms just to fill a field.
For grammar patterns, describe the construction, put a full sentence in example, and leave irrelevant lexical fields empty.
If no useful cards can be made, return {"results":[]}.`;

export function vocabUserPrompt(input: {
  /** One card from its term, rather than a set. */
  single: boolean;
  type: 'topic' | 'text';
  content: string;
  /** The phone's language (learnerLanguage), or null when it was not sent. */
  learner: string | null;
  /** A language asked for outright (explainIn), or null. */
  explain?: string | null;
}): string {
  const { single, type, content, learner, explain } = input;
  const asked = single
    ? `Create one language learning card for this word, phrase, or grammar pattern: "${content}"\n\nReturn exactly one entry: this item itself.`
    : type === 'topic'
      ? `Create language learning cards for this topic, word, phrase, or grammar pattern: "${content}"`
      : `Extract useful language learning cards from this text:\n\n${content}`;
  // Asked for outright settles it, so the phone's language is not sent beside
  // it: one answer on the page, not two to choose between.
  if (explain) return `${asked}\n\nExplain in: ${explain}`;
  return learner ? `${asked}\n\nLearner's phone language: ${learner}` : asked;
}
