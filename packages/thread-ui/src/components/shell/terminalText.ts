import type { IBufferRange, Terminal } from 'xterm';

/** The parts of an xterm buffer that reading its text needs. */
export type TerminalBuffer = Pick<Terminal['buffer']['active'], 'getLine' | 'length'>;

/** Buffer rows are 0-based here; xterm's link ranges are 1-based. */
export interface TerminalCell { x: number; y: number; width: number }

/** A line as the program wrote it: one buffer row, or several the terminal wrapped. */
export interface TerminalLine {
  text: string;
  /** The cell under each UTF-16 unit of `text`. */
  cells: TerminalCell[];
}

/** More wrapped rows than this are not one line a reader points at. */
const MAX_WRAPPED_ROWS = 40;

/** The first buffer row of the wrapped line `row` belongs to. */
export function lineStart(buffer: TerminalBuffer, row: number): number {
  let start = row;
  while (start > 0 && row - start < MAX_WRAPPED_ROWS && buffer.getLine(start)?.isWrapped) start -= 1;
  return start;
}

export function readTerminalLine(buffer: TerminalBuffer, row: number): TerminalLine {
  let text = '';
  const cells: TerminalCell[] = [];
  const start = lineStart(buffer, row);
  for (let y = start; y - start <= MAX_WRAPPED_ROWS; y += 1) {
    const line = buffer.getLine(y);
    if (!line || (y > start && !line.isWrapped)) break;
    let cell = line.getCell(0);
    for (let x = 0; x < line.length; x += 1) {
      cell = line.getCell(x, cell);
      // The second half of a wide character has no width of its own.
      if (!cell || cell.getWidth() === 0) continue;
      const chars = cell.getChars() || ' ';
      text += chars;
      for (let unit = 0; unit < chars.length; unit += 1) cells.push({ x, y, width: cell.getWidth() });
    }
  }
  return { text, cells };
}

/** Where `text.slice(start, end)` stands, as an xterm link range. */
export function lineRange(line: TerminalLine, start: number, end: number): IBufferRange {
  const from = line.cells[start]!;
  const to = line.cells[end - 1]!;
  return { start: { x: from.x + 1, y: from.y + 1 }, end: { x: to.x + to.width, y: to.y + 1 } };
}
