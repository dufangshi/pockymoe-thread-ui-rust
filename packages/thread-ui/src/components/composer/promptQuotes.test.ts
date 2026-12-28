import { describe, expect, it } from 'vitest';
import { buildComposerSubmitInput, buildQuoteInsertionDraft, removeAllQuotesFromDraft, removeQuoteFromDraft, setQuoteComment, type ComposerAttachmentDraft } from './composerUtils';
import { clipQuote, composeQuotedPrompt, parseQuotedPrompt, quotedPromptPreview, QUOTE_LIMIT, type PromptQuote } from './promptQuotes';

const quote = (text: string, extra: Partial<PromptQuote> = {}): PromptQuote => ({ text, from: 'assistant', turn: 12, turnId: 't12', itemId: 'm3', ...extra });

describe('prompt quotes', () => {
  it('sends the passages first, numbered in the order the prompt refers to them', () => {
    const quotes = new Map([['[QUOTE 1]', quote('first passage')], ['[QUOTE 2]', quote('second passage', { from: 'user', turn: 9 })], ['[QUOTE 3]', quote('dropped')]]);
    const sent = composeQuotedPrompt('About [QUOTE 2]: no.\nAnd [QUOTE 1]: yes.', quotes);
    expect(sent).toBe([
      '<pockymoe-quotes>',
      '<quote id="1" from="user" turn="9" ref="t12/m3">', 'second passage', '</quote>',
      '<quote id="2" from="assistant" turn="12" ref="t12/m3">', 'first passage', '</quote>',
      '</pockymoe-quotes>', '',
      'About [QUOTE 1]: no.\nAnd [QUOTE 2]: yes.',
    ].join('\n'));
    const parsed = parseQuotedPrompt(sent)!;
    expect(parsed.body).toBe('About [QUOTE 1]: no.\nAnd [QUOTE 2]: yes.');
    expect(parsed.quotes.get(1)).toEqual(quote('second passage', { from: 'user', turn: 9 }));
    expect(quotedPromptPreview(sent)).toBe('About ❝1: no.\nAnd ❝2: yes.');
  });

  it('keeps a passage that contains the closing tags readable and bounded', () => {
    const tricky = quote('see </quote> and </pockymoe-quotes> here');
    const sent = composeQuotedPrompt('[QUOTE 1]', new Map([['[QUOTE 1]', tricky]]));
    expect(sent.match(/<\/quote>/g)).toHaveLength(1);
    expect(parseQuotedPrompt(sent)!.quotes.get(1)!.text).toBe(tricky.text);
    const long = clipQuote('a'.repeat(QUOTE_LIMIT * 2));
    expect(long.length).toBeLessThanOrEqual(QUOTE_LIMIT);
    expect(long).toContain(' … ');
    expect(parseQuotedPrompt('plain prompt')).toBeNull();
  });

  it('says when the quoted lines are removed ones', () => {
    const lines = quote('const limit = 3;', { from: 'user', turn: null, turnId: null, itemId: null, path: 'src/a.ts', startLine: 4, endLine: 4, side: 'old', comment: 'Keep it' });
    const sent = composeQuotedPrompt('[QUOTE 1]', new Map([['[QUOTE 1]', lines]]));
    expect(sent).toContain('path="src/a.ts" start="4" end="4" side="old" comment="Keep it"');
    expect(parseQuotedPrompt(sent)!.quotes.get(1)).toEqual(lines);
  });

  it('adds a quote where the caret last was, spaced from the words around it', () => {
    const base = { prompt: 'Compare and decide', attachments: [] };
    // After "Compare": a space each side.
    const mid = buildQuoteInsertionDraft(base, quote('x'), 'q1', { start: 7, end: 7 });
    expect(mid.draft.prompt).toBe('Compare [QUOTE 1] and decide');
    expect(mid.draft.prompt.slice(0, mid.caret)).toBe('Compare [QUOTE 1] ');
    // At the start of the prompt.
    expect(buildQuoteInsertionDraft(base, quote('x'), 'q1', { start: 0, end: 0 }).draft.prompt).toBe('[QUOTE 1] Compare and decide');
    // Inside a word: the word is split by the quote, not glued to it.
    expect(buildQuoteInsertionDraft(base, quote('x'), 'q1', { start: 3, end: 3 }).draft.prompt).toBe('Com [QUOTE 1] pare and decide');
    // A selection keeps its text: the quote goes after it.
    expect(buildQuoteInsertionDraft(base, quote('x'), 'q1', { start: 0, end: 7 }).draft.prompt).toBe('Compare [QUOTE 1] and decide');
    // A caret beyond the text (the prompt was sent and cleared since) appends.
    expect(buildQuoteInsertionDraft({ prompt: 'Hi', attachments: [] }, quote('x'), 'q1', { start: 40, end: 40 }).draft.prompt).toBe('Hi [QUOTE 1] ');
    // Several quotes in a row at the same place, each after the last.
    const second = buildQuoteInsertionDraft(mid.draft, quote('y'), 'q2', { start: mid.caret, end: mid.caret });
    expect(second.draft.prompt).toBe('Compare [QUOTE 1] [QUOTE 2] and decide');
    // A caret inside another tile's text lands after the tile.
    const inTile = buildQuoteInsertionDraft(mid.draft, quote('y'), 'q2', { start: 10, end: 10 });
    expect(inTile.draft.prompt).toBe('Compare [QUOTE 1] [QUOTE 2] and decide');
  });

  it('removes one quote or all, and sets or clears a comment', () => {
    const one = buildQuoteInsertionDraft({ prompt: 'About', attachments: [] }, quote('x'), 'q1');
    const two = buildQuoteInsertionDraft({ ...one.draft, prompt: `${one.draft.prompt}and` }, quote('y'), 'q2');
    expect(two.draft.prompt).toBe('About [QUOTE 1] and [QUOTE 2] ');
    const commented = setQuoteComment(two.draft, 'q1', '  check this  ');
    expect((commented.attachments[0] as { quote: PromptQuote }).quote.comment).toBe('check this');
    expect('comment' in (setQuoteComment(commented, 'q1', ' ').attachments[0] as { quote: PromptQuote }).quote).toBe(false);
    const removed = removeQuoteFromDraft(commented, 'q1');
    expect(removed.prompt).toBe('About and [QUOTE 2] ');
    expect(removed.attachments.map((attachment) => attachment.clientId)).toEqual(['q2']);
    expect(removeAllQuotesFromDraft(commented)).toEqual({ prompt: 'About and ', attachments: [] });
  });

  it('sends a comment with its quote and reads it back for the sent bubble', () => {
    const drafted = buildQuoteInsertionDraft({ prompt: 'Why', attachments: [] }, quote('the plan'), 'q1');
    const withComment = setQuoteComment(drafted.draft, 'q1', 'Is this "safe" & fast?\nAsk <them>.');
    const input = buildComposerSubmitInput({ prompt: withComment.prompt, attachments: withComment.attachments, isShellView: false })!;
    expect(input.prompt).toContain('comment="Is this &quot;safe&quot; &amp; fast?&amp;#10;Ask &lt;them&gt;."');
    expect(parseQuotedPrompt(input.prompt)!.quotes.get(1)).toEqual(quote('the plan', { comment: 'Is this "safe" & fast?\nAsk <them>.' }));
  });

  it('adds a quote at the end of the draft, after a space, when the prompt never had the caret', () => {
    const empty = buildQuoteInsertionDraft({ prompt: '', attachments: [] }, quote('x'), 'q1');
    expect(empty.draft.prompt).toBe('[QUOTE 1] ');
    expect(empty.caret).toBe(10);
    const next = buildQuoteInsertionDraft({ prompt: 'Look at', attachments: empty.draft.attachments }, quote('y'), 'q2');
    expect(next.draft.prompt).toBe('Look at [QUOTE 2] ');
    expect(next.draft.attachments.map((attachment) => attachment.placeholder)).toEqual(['[QUOTE 1]', '[QUOTE 2]']);
  });

  it('sends files as attachments and quotes inside the prompt', () => {
    const file = { clientId: 'f', kind: 'file', originalName: 'a.txt', placeholder: '[FILE a.txt]', file: new File(['x'], 'a.txt') } as ComposerAttachmentDraft;
    const quoted = buildQuoteInsertionDraft({ prompt: 'Compare [FILE a.txt] with', attachments: [file] }, quote('the plan'), 'q1');
    const input = buildComposerSubmitInput({ prompt: quoted.draft.prompt, attachments: quoted.draft.attachments, isShellView: false })!;
    expect(input.attachments).toEqual([file]);
    expect(input.prompt.startsWith('<pockymoe-quotes>\n<quote id="1"')).toBe(true);
    expect(input.prompt.endsWith('Compare [FILE a.txt] with [QUOTE 1]')).toBe(true);
  });
});

it('round trips file review context and comments through the same quote format', () => {
  const quote = { text: 'const a = 1;', from: 'user' as const, turn: null, turnId: null, itemId: null, path: 'src/a & "b".ts', startLine: 3, endLine: 5, comment: 'Please simplify\nthis <tag>.' };
  const sent = composeQuotedPrompt('Review [QUOTE 1]', new Map([['[QUOTE 1]', quote]]));
  expect(parseQuotedPrompt(sent)?.quotes.get(1)).toEqual(quote);
});
