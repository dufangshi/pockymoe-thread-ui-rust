/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import { Terminal } from 'xterm';
import { findInTerminal, matchNear } from './findInTerminal';
import { findBarBelow } from './TerminalFind';

async function printed(text: string, options: { cols?: number; rows?: number; scrollback?: number } = {}) {
  const terminal = new Terminal({ cols: 20, rows: 5, ...options });
  await new Promise<void>(resolve => terminal.write(text, resolve));
  return terminal;
}

describe('findInTerminal', () => {
  it('finds text whatever its letter case, oldest first, and takes the query literally', async () => {
    const terminal = await printed('Error: a.b\r\nok\r\nerror ERROR\r\naXb');
    expect(findInTerminal(terminal.buffer.active, 'error').matches).toEqual([
      [{ x: 0, y: 0, width: 5 }], [{ x: 0, y: 2, width: 5 }], [{ x: 6, y: 2, width: 5 }],
    ]);
    expect(findInTerminal(terminal.buffer.active, 'a.b').matches).toEqual([[{ x: 7, y: 0, width: 3 }]]);
    expect(findInTerminal(terminal.buffer.active, '').matches).toEqual([]);
  });

  it('follows a line the terminal wrapped, and counts wide characters as two cells', async () => {
    const terminal = await printed('0123456789012345needle\r\n中文 needle');
    expect(findInTerminal(terminal.buffer.active, 'needle').matches).toEqual([
      [{ x: 16, y: 0, width: 4 }, { x: 0, y: 1, width: 2 }],
      [{ x: 5, y: 2, width: 6 }],
    ]);
    expect(findInTerminal(terminal.buffer.active, '文').matches).toEqual([[{ x: 2, y: 2, width: 2 }]]);
  });

  it('stops at the newest matches when there are too many', async () => {
    const terminal = await printed(Array.from({ length: 30 }, (_, n) => `x${n}`).join('\r\n'), { scrollback: 100 });
    const { matches, more } = findInTerminal(terminal.buffer.active, 'x', 10);
    expect(more).toBe(true);
    expect(matches.map(match => match[0]!.y)).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
  });

  it('searches a full scrollback quickly', async () => {
    const terminal = await printed(Array.from({ length: 3200 }, (_, n) => `line ${n} ${'text '.repeat(16)}`).join('\r\n'), { cols: 120, rows: 30, scrollback: 3000 });
    const started = performance.now();
    expect(findInTerminal(terminal.buffer.active, 'line 3100').matches).toHaveLength(1);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('stands on the newest match at or above a place, else on the first', () => {
    const at = (y: number, x = 0) => [{ x, y, width: 1 }];
    const matches = [at(3), at(5, 2), at(5, 8), at(9)];
    expect(matchNear(matches, 7)).toBe(2);
    expect(matchNear(matches, 5, 2)).toBe(1);
    expect(matchNear(matches, 1)).toBe(0);
    expect(matchNear([], 1)).toBe(-1);
  });
});

describe('where the find bar goes', () => {
  const at = (cursorY: number, baseY = 0, type = 'normal') => ({ cols: 40, rows: 20, buffer: { active: { type, baseY, cursorY } } }) as never;
  const phone = { clientWidth: 390, clientHeight: 340 }, desktop = { clientWidth: 900, clientHeight: 340 };
  it('goes below short output only where a line cannot be read beside it', () => {
    expect(findBarBelow(at(4), phone)).toBe(true);
    expect(findBarBelow(at(4), desktop)).toBe(false);
  });
  it('stays on top once the output reaches the end, scrolls or is a full screen', () => {
    expect(findBarBelow(at(17), phone)).toBe(false);
    expect(findBarBelow(at(4, 30), phone)).toBe(false);
    expect(findBarBelow(at(4, 0, 'alternate'), phone)).toBe(false);
  });
});
