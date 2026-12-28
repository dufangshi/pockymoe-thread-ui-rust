import { describe, expect, it } from 'vitest';
import { diffWordMarks, markTokens, WORD_MARK_LIMITS } from './wordMarks';

const marked = (diff: string) => {
  const lines = diff.split('\n');
  const marks = diffWordMarks(lines, line => line[0] === '-' ? 'remove' : line[0] === '+' ? 'add' : line[0] === '\\' ? 'note' : null, line => line.slice(1));
  return Object.fromEntries([...marks].map(([index, ranges]) => [index, ranges.map(range => lines[index]!.slice(1).slice(range.start, range.end))]));
};

describe('diffWordMarks', () => {
  it('marks only the words that changed between a removed line and its replacement', () => {
    expect(marked('-const limit = total * 100;\n+const limit = total * 50;')).toEqual({ 0: ['100'], 1: ['50'] });
  });
  it('marks words added in one line and none on the other side', () => {
    expect(marked('-run(task);\n+run(task, retry);')).toEqual({ 1: [', retry'] });
  });
  it('pairs a removed line with the added line it became, not the first one', () => {
    expect(marked('-return price(total);\n+const limited = clamp(percent);\n+return price(limited);')).toEqual({ 0: ['total'], 2: ['limited'] });
  });
  it('leaves lines alone that share too little', () => {
    expect(marked('-return total - (total * percent) / 100;\n+const limited = Math.min(percent, 100);')).toEqual({});
  });
  it('compares CJK text character by character', () => {
    expect(marked('-金额向下取整到分\n+金额四舍五入到分')).toEqual({ 0: ['向下取整'], 1: ['四舍五入'] });
  });
  it('keeps context apart from a block and a missing final newline inside it', () => {
    expect(marked('-let a = one;\n same\n+let a = two;')).toEqual({});
    expect(marked('-let a = one;\n\\ No newline at end of file\n+let a = two;')).toEqual({ 0: ['one'], 2: ['two'] });
  });
  it('does not compare very long lines', () => {
    const long = 'x '.repeat(WORD_MARK_LIMITS.lineLength);
    expect(marked(`-${long}a\n+${long}b`)).toEqual({});
  });
  it('stays quick on a very large diff', () => {
    const removed = Array.from({ length: 20_000 }, (_, index) => `-const value${index} = compute(${index}, "a");`);
    const added = Array.from({ length: 20_000 }, (_, index) => `+const value${index} = compute(${index}, "b");`);
    const start = performance.now();
    marked([...removed, ...added].join('\n'));
    const mixed = removed.flatMap((line, index) => [line, added[index]!, ' context']);
    expect(Object.keys(marked(mixed.join('\n'))).length).toBeGreaterThan(1_000);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe('markTokens', () => {
  it('cuts highlighted tokens at a mark and keeps each piece\'s token', () => {
    const tokens = [{ content: 'total', color: 'a' }, { content: ' * 100', color: 'b' }];
    expect(markTokens(tokens, [{ start: 3, end: 8 }]).map(piece => [piece.content, piece.marked, piece.token.color])).toEqual([
      ['tot', false, 'a'], ['al', true, 'a'], [' * ', true, 'b'], ['100', false, 'b'],
    ]);
  });
  it('returns the tokens as they are without marks', () => {
    expect(markTokens([{ content: 'a' }], undefined)).toEqual([{ content: 'a', marked: false, token: { content: 'a' } }]);
  });
});
