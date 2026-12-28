import { plainSearchText } from '../ConversationSearchControls';

const LONG_ENOUGH = 28;
// A CJK character says about as much as two letters.
const weight = (text: string) => [...text].reduce((total, char) => total + (char > '\u2e7f' ? 2 : 1), 0);

function sentences(text: string): string[] {
  if (typeof Intl.Segmenter === 'function') return [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)].map((part) => part.segment.trim()).filter(Boolean);
  return text.split(/(?<=[。！？])|(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
}

/**
 * How an answer ends, in plain words: its last sentence, with the ones before it
 * while that is only a "Done.". Code, tables and rules are not sentences.
 * `markdown` may be the tail of a longer answer.
 */
export function lastSentence(markdown: string) {
  const prose = markdown.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1\s*$/gm, '\n\n').split(/\n{2,}|\n(?=\s*(?:[-*+]|\d+[.)])\s)/)
    .filter((block) => !/^\s*\|/.test(block) && !/^\s*(?:[-*_]\s*){3,}$/.test(block))
    .map((block) => plainSearchText(block.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''))).filter((block) => /[\p{L}\p{N}]/u.test(block));
  let result = '';
  for (const sentence of prose.flatMap(sentences).reverse()) {
    if (result && weight(result) >= LONG_ENOUGH) break;
    result = result ? `${sentence}${/[。！？]$/.test(sentence) ? '' : ' '}${result}` : sentence;
  }
  return result;
}
