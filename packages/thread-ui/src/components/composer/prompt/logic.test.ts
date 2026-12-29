import { describe, expect, it } from 'vitest';
import { middleNameSplit } from '../../copy/MiddleName';
import { DeletionRun, planDeletion } from './engine/deletionGuard';
import { EditHistory } from './engine/history';
import {
  findLostCards,
  relocateCards,
  shiftPastPlacements,
  snapRange,
  tokenizePrompt,
} from './engine/markers';
import { collapsedAt, findChange, mapOffset, normalizeNewlines } from './engine/text';
import type { CardDescriptor, CardSpan, SerializedPrompt } from './engine/types';
import { createLayoutState, reduceLayout } from './layoutState';

function quote(ordinal: number): CardDescriptor {
  return {
    clientId: `quote-${ordinal}`,
    kind: 'quote',
    placeholder: `[QUOTE ${ordinal}]`,
    originalName: `Passage ${ordinal}`,
    ordinal,
  };
}

function serialize(text: string, placeholders: readonly string[]): SerializedPrompt {
  const cards: CardSpan[] = [];
  for (const placeholder of placeholders) {
    const start = text.indexOf(placeholder);
    cards.push({ placeholder, start, end: start + placeholder.length });
  }
  return { text, cards };
}

function render(tokens: ReturnType<typeof tokenizePrompt>): string[] {
  return tokens.map((token) =>
    token.kind === 'text' ? token.text : `<${token.card.clientId}>`,
  );
}

describe('text changes', () => {
  it('finds the smallest changed region', () => {
    expect(findChange('one two three', 'one 2 three')).toEqual({
      start: 4,
      removedEnd: 7,
      insertedEnd: 5,
    });
  });

  it('keeps surrogate pairs whole', () => {
    expect(findChange('a😀b', 'a😁b')).toEqual({ start: 1, removedEnd: 3, insertedEnd: 3 });
  });

  it('maps offsets around a change', () => {
    const change = { start: 2, removedEnd: 5, insertedEnd: 9 };
    expect([1, 2, 3, 5, 6].map((offset) => mapOffset(change, offset))).toEqual([1, 2, 9, 9, 10]);
  });

  it('normalizes foreign line endings', () => {
    expect(normalizeNewlines('one\r\ntwo\rthree\n')).toBe('one\ntwo\nthree\n');
  });
});

describe('markers', () => {
  it('creates cards only for registered placeholders', () => {
    const tokens = tokenizePrompt('see [QUOTE 1] and [QUOTE 2]', [quote(1)]);
    expect(render(tokens)).toEqual(['see ', '<quote-1>', ' and [QUOTE 2]']);
  });

  it('prefers the longest placeholder at the same position', () => {
    const short: CardDescriptor = { ...quote(1), clientId: 'short', placeholder: '[QUOTE' };
    const tokens = tokenizePrompt('[QUOTE 10][QUOTE 1]', [short, quote(1), quote(10)]);
    expect(render(tokens)).toEqual(['<quote-10>', '<quote-1>']);
  });

  it('snaps offsets out of a marker', () => {
    const prompt = serialize('a [QUOTE 1] b', ['[QUOTE 1]']);
    expect(snapRange(prompt, collapsedAt(4))).toEqual(collapsedAt(2));
    expect(snapRange(prompt, collapsedAt(10))).toEqual(collapsedAt(11));
    expect(snapRange(prompt, { start: 4, end: 6 })).toEqual({ start: 2, end: 11 });
    expect(snapRange(prompt, { start: -3, end: 99 })).toEqual({ start: 0, end: 13 });
  });

  it('reports only cards that were not released', () => {
    const { cards } = serialize('[QUOTE 1][QUOTE 2]', ['[QUOTE 1]', '[QUOTE 2]']);
    expect(findLostCards(cards, [], new Set(['[QUOTE 1]']))).toEqual([cards[1]]);
    expect(findLostCards(cards, cards, new Set())).toEqual([]);
  });

  it('keeps a lost card between the words that survived a rewrite', () => {
    const before = serialize('see [QUOTE 1] after that', ['[QUOTE 1]']);
    const [placement] = relocateCards(before, serialize('view after that', []), before.cards);
    expect(placement?.offset).toBe(4);
  });

  it('keeps a leading card ahead of the rewritten sentence', () => {
    const before = serialize('[QUOTE 1] rough words', ['[QUOTE 1]']);
    const placements = relocateCards(before, serialize('Clean sentence.', []), before.cards);
    expect(placements[0]).toMatchObject({ offset: 0, precedesChange: true });
    expect(shiftPastPlacements(15, placements)).toBe(24);
  });

  it('preserves the order of lost and surviving cards', () => {
    const before = serialize('[QUOTE 1][QUOTE 2][QUOTE 3]', [
      '[QUOTE 1]',
      '[QUOTE 2]',
      '[QUOTE 3]',
    ]);
    const lost = before.cards.filter((card) => card.placeholder !== '[QUOTE 2]');
    const placements = relocateCards(before, serialize('[QUOTE 2]', ['[QUOTE 2]']), lost);
    expect(placements.map((placement) => placement.offset)).toEqual([0, 9]);
  });
});

describe('deletion guard', () => {
  const { cards } = serialize('old [QUOTE 1] rough words', ['[QUOTE 1]']);

  it('leaves ordinary deletions to the browser', () => {
    const request = { caret: 25, direction: 'backward', target: { start: 24, end: 25 } } as const;
    expect(planDeletion({ ...request, cards })).toEqual({ kind: 'native' });
  });

  it('limits a wide deletion to the text beside the nearest card', () => {
    const request = { caret: 25, direction: 'backward', target: { start: 0, end: 25 } } as const;
    expect(planDeletion({ ...request, cards })).toEqual({
      kind: 'text',
      range: { start: 13, end: 25 },
    });
    const forward = { caret: 0, direction: 'forward', target: { start: 0, end: 25 } } as const;
    expect(planDeletion({ ...forward, cards })).toEqual({
      kind: 'text',
      range: { start: 0, end: 4 },
    });
  });

  it('targets an adjacent card without needing target ranges', () => {
    const request = { caret: 13, direction: 'backward', target: null } as const;
    expect(planDeletion({ ...request, cards })).toMatchObject({ kind: 'card' });
  });

  it('never lets one continuous run consume a card', () => {
    const run = new DeletionRun(160);
    run.passText(0);
    const verdicts = [10, 20, 30, 40].map((at) => run.hitCard('card', at, false));
    expect(verdicts).toEqual(['arm', 'hold', 'hold', 'hold']);
    expect(run.hitCard('card', 600, true)).toBe('hold');
  });

  it('removes a card on a second separate press', () => {
    const run = new DeletionRun(160);
    expect(run.hitCard('card', 0, false)).toBe('arm');
    expect(run.hitCard('card', 240, false)).toBe('remove');
  });
});

describe('history', () => {
  const entry = (text: string) => ({ text, selection: collapsedAt(text.length) });

  it('groups quick typing and separates other edits', () => {
    const history = new EditHistory(entry(''));
    history.record(entry('a'), 'insert', 0);
    history.record(entry('ab'), 'insert', 100);
    history.record(entry('ab pasted'), 'replace', 150);
    expect(history.undo()?.text).toBe('ab');
    expect(history.undo()?.text).toBe('');
    expect(history.undo()).toBeNull();
    expect(history.redo()?.text).toBe('ab');
  });

  it('starts a new step after an undo and drops the redo branch', () => {
    const history = new EditHistory(entry(''));
    history.record(entry('a'), 'insert', 0);
    history.undo();
    history.record(entry('b'), 'insert', 10);
    expect(history.redo()).toBeNull();
    expect(history.undo()?.text).toBe('');
  });

  it('breaks a typing group when the caret moves', () => {
    const history = new EditHistory(entry(''));
    history.record(entry('ab'), 'insert', 0);
    history.noteSelection(collapsedAt(0));
    history.record({ text: 'xab', selection: collapsedAt(1) }, 'insert', 50);
    expect(history.undo()).toEqual({ text: 'ab', selection: collapsedAt(0) });
  });
});

describe('layout state', () => {
  it('folds only on an explicit signal and keeps the open state after clearing', () => {
    const open = reduceLayout(createLayoutState(false), { type: 'expand' });
    const typed = reduceLayout(open, { type: 'content', hasText: true, origin: 'input' });
    expect(typed.mode).toBe('open');
    expect(reduceLayout(typed, { type: 'fold' }).mode).toBe('folded');
    const cleared = reduceLayout(typed, { type: 'content', hasText: false, origin: 'host' });
    expect(cleared.mode).toBe('open');
    expect(reduceLayout(cleared, { type: 'fold' }).mode).toBe('rest');
  });

  it('opens for inserted content but stays quiet when a draft is loaded', () => {
    const rest = createLayoutState(false);
    const inserted = { type: 'content', hasText: true, origin: 'host' } as const;
    expect(reduceLayout(rest, inserted).mode).toBe('open');
    expect(reduceLayout(rest, { ...inserted, origin: 'load' }).mode).toBe('folded');
  });
});

describe('card names', () => {
  it('shortens long names without losing the extension or splitting emoji', () => {
    const name = `${'👩‍💻'.repeat(30)}-ok.pdf`;
    const split = middleNameSplit(name);
    expect(name.slice(0, split)).toBe('👩‍💻'.repeat(29));
    expect(name.slice(split)).toBe('👩‍💻-ok.pdf');
  });
});
