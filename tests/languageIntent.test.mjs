import assert from 'node:assert/strict';
import test from 'node:test';
import { looksLikeLanguageLearning as says } from '../lib/languageIntent.ts';

test('a language to learn turns Language on', () => {
  for (const typed of [
    'I want to learn Italian', 'Italian phrases for ordering food', 'German', 'Spanish for beginners',
    'how to order coffee in Spanish', 'JLPT N5 vocabulary in Japanese', 'Korean greetings',
    'How do you say thank you in Thai?', 'French verbs and conjugation', 'Deutsch lernen',
    '学日语', '我要学中文', '中文的点餐用语', '日语五十音', '英语口语', '法语', '西班牙语常用短语',
    '用日语说你好', '这个用英文怎么说', 'Thank you in Thai', 'Aprender français',
  ]) assert.equal(says(typed), true, typed);
});

test('a subject that only names a country or a word list does not', () => {
  for (const typed of [
    'The French Revolution', 'Japanese art history', 'Italian Renaissance painters', '日本历史',
    'Biology vocabulary', 'Key words in macroeconomics', 'German history 1919–1945', 'Chinese medicine',
    'Photosynthesis', '光合作用', 'Organic chemistry reactions', 'Paintings in Italian museums', '',
  ]) assert.equal(says(typed), false, typed);
});
