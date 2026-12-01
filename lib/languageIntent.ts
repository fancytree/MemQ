/**
 * Whether what someone typed into "What do you want to learn?" is a language to
 * learn, so that the create page can turn on Language for them (app/create.tsx).
 *
 * Read on the device, as they type, so the switch is already on before anything
 * is generated: a language lesson is written by another generator, with readings
 * and examples, and finding out afterwards would mean paying for the set twice.
 *
 * It errs towards saying no. Turning the switch on uninvited is only welcome when
 * it is right, and it is undone in a tap, but a lesson on the French Revolution
 * turned into a vocabulary list is the kind of wrong that makes people stop
 * trusting the screen. So a language's name alone is not enough — "Japanese art",
 * "日本历史" — and neither is a word like "vocabulary" alone — "biology
 * vocabulary". It takes a language and a sign of learning it ("Italian phrases",
 * "学日语", "how to order coffee in Spanish"), a phrase that only ever means it
 * ("how do you say", "怎么说"), or a box holding nothing but a language's name.
 */

/** Names of languages people learn, as they are typed: English, Chinese, and
 *  the language's own name. Lower case; Latin names are matched as whole words. */
const NAMES = [
  'english', 'chinese', 'mandarin', 'cantonese', 'japanese', 'korean', 'spanish', 'french',
  'german', 'italian', 'portuguese', 'russian', 'arabic', 'hindi', 'thai', 'vietnamese',
  'dutch', 'swedish', 'norwegian', 'danish', 'finnish', 'turkish', 'greek', 'polish',
  'indonesian', 'malay', 'hebrew', 'ukrainian', 'czech', 'tagalog', 'persian', 'swahili',
  'español', 'espanol', 'français', 'francais', 'deutsch', 'italiano', 'português', 'portugues',
  'nihongo', 'русский',
];
const NAMES_CJK = [
  '中文', '汉语', '漢語', '普通话', '普通話', '粤语', '粵語', '英语', '英文', '英語', '日语', '日語', '日文',
  '日本語', '韩语', '韓語', '韩文', '韓文', '한국어', '法语', '法語', '德语', '德語', '西班牙语', '西班牙語',
  '意大利语', '意大利語', '葡萄牙语', '葡萄牙語', '俄语', '俄語', '阿拉伯语', '阿拉伯語', '泰语', '泰語',
  '越南语', '越南語', '荷兰语', '瑞典语', '土耳其语', '希腊语', '波兰语', '印尼语',
];

/** Signs that the language is what is being learned, not the subject's country. */
const LEARNING = [
  'learn', 'learning', 'study', 'studying', 'practice', 'practise', 'speak', 'speaking', 'say',
  'saying', 'word', 'words', 'vocab', 'vocabulary', 'phrase', 'phrases', 'expression', 'expressions',
  'sentence', 'sentences', 'grammar', 'verb', 'verbs', 'conjugation', 'conjugations', 'pronunciation',
  'pronounce', 'slang', 'idiom', 'idioms', 'greeting', 'greetings', 'beginner', 'beginners',
  'basics', 'basic', 'lesson', 'lessons', 'course', 'conversation', 'conversational', 'travel',
  'order', 'ordering', 'hsk', 'jlpt', 'topik', 'dele', 'delf', 'ielts', 'toefl', 'kanji',
  'hiragana', 'katakana', 'hangul', 'pinyin',
  // The same in the languages people most often type it in.
  'lernen', 'wortschatz', 'aprender', 'vocabulario', 'apprendre', 'vocabulaire', 'imparare',
  'parole', 'frasi', 'estudiar', 'frases',
];
const LEARNING_CJK = [
  '勉強', '공부', '단어',
  '学', '學', '练', '練', '说', '說', '讲', '講', '单词', '單詞', '词汇', '詞彙', '短语', '短語', '句子',
  '口语', '口語', '语法', '語法', '发音', '發音', '用语', '用語', '会话', '會話', '入门', '入門', '基础',
  '基礎', '考试', '五十音', '假名', '拼音', '汉字',
];

/** Phrases that mean a language is being learned whichever one it is. */
const ALWAYS = [/\bhow (do|would|can) (you|i) say\b/i, /\bhow to say\b/i, /怎么说|怎麼說|用.{1,6}[语語文]说/];

const word = (text: string) => new RegExp(`(^|[^\\p{L}])(${text})(?=$|[^\\p{L}])`, 'iu');
const ANY_NAME = word(NAMES.join('|'));
const ANY_LEARNING = word(LEARNING.join('|'));
/** "… in Spanish" at the end: how something is said. Not "paintings in Italian museums". */
const SAID_IN = new RegExp(`(^|[^\\p{L}])in (${NAMES.join('|')})\\s*[?.!。？！]*$`, 'iu');

export function looksLikeLanguageLearning(typed: string): boolean {
  const text = typed.replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (ALWAYS.some((pattern) => pattern.test(text))) return true;

  const named = ANY_NAME.test(text) || NAMES_CJK.some((name) => text.includes(name));
  if (!named) return false;

  // Nothing but the language: "German", "日语", "Spanish for beginners" is caught below.
  const rest = text
    .replace(ANY_NAME, ' ')
    .replace(new RegExp(NAMES_CJK.join('|'), 'g'), ' ')
    .replace(/[\s.,;:!?。，、；：！？]+/g, '');
  if (!rest) return true;

  return ANY_LEARNING.test(text) || SAID_IN.test(text) || LEARNING_CJK.some((sign) => text.includes(sign));
}
