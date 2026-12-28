/**
 * Word-level marks in a diff: which characters of a removed line and the added
 * line that replaced it are different. Every diff the app draws (the
 * conversation's edits, a request card, the Git panel, a PR review) takes its
 * marks from here, so a changed word looks the same everywhere.
 *
 * Marks help only when the two lines are versions of one line. Lines that share
 * too little, are very long, or sit in a very large diff carry none.
 */

/** Changed characters of one line, `start` inclusive and `end` exclusive. */
export interface WordRange { start: number; end: number }

/** What a line is: null (context, a hunk header) ends a block of changes, a
    `note` (`\\ No newline at end of file`) does not. */
export type DiffLineSide = 'remove' | 'add' | 'note' | null;

export const WORD_MARK_LIMITS = {
  /** A longer line (minified code, data) is not compared. */
  lineLength: 1_000,
  /** Words left to compare per side once the equal start and end are dropped. */
  words: 160,
  /** Removed × added lines weighed against each other in one block; beyond it they pair in order. */
  blockPairs: 400,
  /** Characters compared in one diff; what follows stays unmarked. */
  totalChars: 200_000,
} as const;

/** Below this share of common text two lines are different lines, not one edited. */
const SAME_LINE = 0.5;

// A word, one CJK character, a run of spaces, or one other sign.
const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}_]+|\s+|[^\s]/gu;
const blank = (word: string) => /^\s/.test(word);
const words = (line: string) => line.match(WORD) ?? [];

/** How much of two lines is common, 0 to 1, by the words they share (order ignored). */
function likeness(left: readonly string[], right: readonly string[]) {
  const counts = new Map<string, number>();
  let total = 0, common = 0;
  for (const word of left) {
    if (blank(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
    total += word.length;
  }
  for (const word of right) {
    if (blank(word)) continue;
    total += word.length;
    const rest = counts.get(word) ?? 0;
    if (rest > 0) { counts.set(word, rest - 1); common += word.length * 2; }
  }
  return total ? common / total : 0;
}

/** The changed words of one line as ranges; a space between two of them joins them. */
function ranges(line: readonly string[], kept: readonly boolean[]) {
  const result: WordRange[] = [];
  let at = 0;
  line.forEach((word, index) => {
    const end = at + word.length;
    if (!kept[index]) {
      const last = result.at(-1);
      if (last && last.end === at) last.end = end;
      else if (last && index > 0 && blank(line[index - 1]!) && last.end === at - line[index - 1]!.length) last.end = end;
      else result.push({ start: at, end });
    }
    at = end;
  });
  return result;
}

function compare(left: readonly string[], right: readonly string[]) {
  const keptLeft = new Array<boolean>(left.length).fill(false);
  const keptRight = new Array<boolean>(right.length).fill(false);
  let head = 0;
  while (head < left.length && head < right.length && left[head] === right[head]) { keptLeft[head] = keptRight[head] = true; head += 1; }
  let tail = 0;
  while (tail < left.length - head && tail < right.length - head && left[left.length - 1 - tail] === right[right.length - 1 - tail]) {
    keptLeft[left.length - 1 - tail] = keptRight[right.length - 1 - tail] = true;
    tail += 1;
  }
  const rows = left.length - head - tail, columns = right.length - head - tail;
  if (rows > WORD_MARK_LIMITS.words || columns > WORD_MARK_LIMITS.words) return null;
  if (rows > 0 && columns > 0) {
    const width = columns + 1;
    const longest = new Uint32Array((rows + 1) * width);
    for (let row = rows - 1; row >= 0; row -= 1) for (let column = columns - 1; column >= 0; column -= 1) {
      const word = left[head + row]!;
      longest[row * width + column] = word === right[head + column]
        ? longest[(row + 1) * width + column + 1]! + word.length
        : Math.max(longest[(row + 1) * width + column]!, longest[row * width + column + 1]!);
    }
    for (let row = 0, column = 0; row < rows && column < columns;) {
      if (left[head + row] === right[head + column]
        && longest[row * width + column] === longest[(row + 1) * width + column + 1]! + left[head + row]!.length) {
        keptLeft[head + row] = keptRight[head + column] = true;
        row += 1; column += 1;
      } else if (longest[(row + 1) * width + column]! >= longest[row * width + column + 1]!) row += 1;
      else column += 1;
    }
  }
  return { left: ranges(left, keptLeft), right: ranges(right, keptRight) };
}

/** Which removed line became which added line, in order: `[removed, added]` indexes. */
function pair(removed: readonly string[][], added: readonly string[][]) {
  if (removed.length * added.length > WORD_MARK_LIMITS.blockPairs) {
    return Array.from({ length: Math.min(removed.length, added.length) }, (_, index) => [index, index] as const)
      .filter(([left, right]) => likeness(removed[left]!, added[right]!) >= SAME_LINE);
  }
  const width = added.length + 1;
  const score = removed.map(left => added.map(right => { const value = likeness(left, right); return value >= SAME_LINE ? value : 0; }));
  const best = new Float64Array((removed.length + 1) * width);
  for (let left = removed.length - 1; left >= 0; left -= 1) for (let right = added.length - 1; right >= 0; right -= 1) {
    const both = score[left]![right]! ? best[(left + 1) * width + right + 1]! + score[left]![right]! : 0;
    best[left * width + right] = Math.max(both, best[(left + 1) * width + right]!, best[left * width + right + 1]!);
  }
  const pairs: (readonly [number, number])[] = [];
  for (let left = 0, right = 0; left < removed.length && right < added.length;) {
    const value = best[left * width + right]!;
    if (score[left]![right]! && value === best[(left + 1) * width + right + 1]! + score[left]![right]!) { pairs.push([left, right]); left += 1; right += 1; }
    else if (value === best[(left + 1) * width + right]) left += 1;
    else right += 1;
  }
  return pairs;
}

/**
 * The marks of a diff, by line index. `side(line)` says what a line is and
 * `code(line)` is its text without the leading sign.
 */
export function diffWordMarks<Line>(lines: readonly Line[], side: (line: Line) => DiffLineSide, code: (line: Line) => string): Map<number, WordRange[]> {
  const marks = new Map<number, WordRange[]>();
  let budget: number = WORD_MARK_LIMITS.totalChars;
  let removed: number[] = [], added: number[] = [];
  const flush = () => {
    if (removed.length && added.length && budget > 0) {
      const read = (indexes: number[]) => indexes.map(index => {
        const text = code(lines[index]!);
        budget -= text.length;
        return text.length > WORD_MARK_LIMITS.lineLength ? [] : words(text);
      });
      const left = read(removed), right = read(added);
      if (budget > 0) for (const [from, to] of pair(left, right)) {
        const result = compare(left[from]!, right[to]!);
        if (!result) continue;
        if (result.left.length) marks.set(removed[from]!, result.left);
        if (result.right.length) marks.set(added[to]!, result.right);
      }
    }
    removed = []; added = [];
  };
  for (let index = 0; index < lines.length && budget > 0; index += 1) {
    const kind = side(lines[index]!);
    if (kind === 'remove') { if (added.length) flush(); removed.push(index); }
    else if (kind === 'add') added.push(index);
    else if (kind !== 'note') flush();
  }
  flush();
  return marks;
}

export interface MarkedToken<Token> { content: string; marked: boolean; token: Token }

/** Highlighted tokens cut where a mark starts or ends, so each piece keeps its syntax colour. */
export function markTokens<Token extends { content: string }>(tokens: readonly Token[], marks: readonly WordRange[] | undefined): MarkedToken<Token>[] {
  if (!marks?.length) return tokens.map(token => ({ content: token.content, marked: false, token }));
  const pieces: MarkedToken<Token>[] = [];
  let at = 0, next = 0;
  for (const token of tokens) {
    const end = at + token.content.length;
    let from = at;
    while (from < end) {
      while (next < marks.length && marks[next]!.end <= from) next += 1;
      const mark = marks[next];
      const marked = Boolean(mark && mark.start <= from);
      const to = Math.min(end, !mark ? end : marked ? mark.end : mark.start);
      pieces.push({ content: token.content.slice(from - at, to - at), marked, token });
      from = to;
    }
    at = end;
  }
  return pieces;
}

/** A syntax colour on a removed or added line. The highlighter's colours are
    drawn for a plain ground; on the coloured one, and more on a marked word,
    they are pulled towards the text colour so comments stay readable. */
export function diffTokenColor(color: string | undefined, marked: boolean) {
  return color ? `color-mix(in oklch, ${color} ${marked ? 40 : 65}%, var(--theme-fg))` : undefined;
}
