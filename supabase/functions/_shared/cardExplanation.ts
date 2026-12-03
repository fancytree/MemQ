/**
 * What a card's explanation is for, said once to every model that writes cards:
 * MemQ's MCP tools (an external AI) and the app's own generators (generate-terms,
 * generate-vocab-terms, through vocabPrompt.ts).
 *
 * Practice shows the card's explanation on the back of every question about the
 * card, the questions the app builds itself included, and the lesson shows it
 * under the card. A question has no explanation of its own: one written there was
 * never shown, and would only repeat this one.
 */
export const CARD_EXPLANATION = 'Write one for every card: one or two short sentences, in the learner’s language, on why it matters, how it is used, or how to tell it from what it is easily confused with. Do not repeat the definition. It is shown under the card and on the back of every practice question about it.';
