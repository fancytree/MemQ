/**
 * What the "What do you want to learn?" box says before anything is typed.
 *
 * The same box is on two screens — making a lesson, and adding cards to one —
 * so what it says is said once, here.
 *
 * It is not the same hint for both kinds of lesson. "Enter a topic" is the right
 * thing to say about the French Revolution. Said about a language it gets
 * answers like "I want to learn Chinese", which names a language and nothing to
 * make cards of: the cards come back as that sentence, on a card. A language
 * lesson is asked for by saying what the language is *for* — so that is what
 * the hint shows, by example.
 */
export function learnHint(mode: 'language' | 'knowledge'): string {
  return mode === 'language'
    // No longer than the other one: the box shows two lines of hint on a phone,
    // and a third is cut off mid-sentence.
    ? 'Like Italian for ordering food. Or paste words or a text.'
    : 'Type what you want to learn, paste text, or enter a topic.';
}
