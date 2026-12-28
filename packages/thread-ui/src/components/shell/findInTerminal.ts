import { lineStart, readTerminalLine, type TerminalBuffer } from './terminalText';

/** One stretch of cells on one buffer row. */
export interface TerminalSpan { x: number; y: number; width: number }
/** A match, in one piece per row it wraps over. */
export type TerminalMatch = TerminalSpan[];

/** A common word in a full scrollback stops here; the count then says "1000+". */
export const TERMINAL_FIND_LIMIT = 1000;

/** Every place `query` stands in the terminal, oldest first, letter case ignored.
    Keeps the newest matches when there are more than the limit. */
export function findInTerminal(buffer: TerminalBuffer, query: string, limit = TERMINAL_FIND_LIMIT): { matches: TerminalMatch[]; more: boolean } {
  if (!query) return { matches: [], more: false };
  const literal = query.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  const present = new RegExp(literal, 'i'), every = new RegExp(literal, 'gi');
  const newestFirst: TerminalMatch[] = [];
  for (let row = buffer.length - 1; row >= 0; row -= 1) {
    const start = lineStart(buffer, row);
    let text = '';
    for (let y = start; y <= row; y += 1) text += buffer.getLine(y)?.translateToString(y === row) ?? '';
    if (present.test(text)) {
      // Cells are read only for lines that match: reading them all costs far more.
      const line = readTerminalLine(buffer, row);
      const found: TerminalMatch[] = [];
      for (const match of line.text.matchAll(every)) {
        const spans: TerminalMatch = [];
        for (const cell of line.cells.slice(match.index, match.index + match[0].length)) {
          const last = spans.at(-1);
          if (!last || last.y !== cell.y) spans.push({ ...cell });
          else last.width = cell.x + cell.width - last.x;
        }
        found.push(spans);
      }
      newestFirst.push(...found.reverse());
      if (newestFirst.length > limit) return { matches: newestFirst.slice(0, limit).reverse(), more: true };
    }
    row = start;
  }
  return { matches: newestFirst.reverse(), more: false };
}

/** The match to stand on: the one a reader was on, else the newest at or above `row`. */
export function matchNear(matches: TerminalMatch[], row: number, x = Number.POSITIVE_INFINITY): number {
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const { y, x: column } = matches[index]![0]!;
    if (y < row || (y === row && column <= x)) return index;
  }
  return matches.length ? 0 : -1;
}
