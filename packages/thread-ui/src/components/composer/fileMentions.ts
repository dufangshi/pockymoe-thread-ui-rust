import { isPlainWorkspacePath } from '../workspacePathLinks';

/** A file the device found for the `@` list; `path` is relative to the thread's directory. */
export interface ComposerFileMatch {
  path: string;
}

/** Answers with matching files, or null when this device or caller has none to offer. */
export type ComposerFileSearch = (query: string, signal: AbortSignal) => Promise<ComposerFileMatch[] | null>;

/** An `@` being typed: where it stands and what follows it up to the caret. */
export interface FileMention {
  start: number;
  query: string;
}

const MAX_QUERY = 200;

/** The mention the caret stands in. `@` counts at the start of a word: after a
    letter of an address (`me@host`) it does not, but after Chinese text, which
    has no spaces, it does. */
export function mentionAt(text: string, caret: number): FileMention | null {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start < 0 || caret - start > MAX_QUERY) return null;
  const query = before.slice(start + 1);
  if (/[\s\u3000]/.test(query)) return null;
  if (start > 0 && /[A-Za-z0-9_.+@/-]/.test(text[start - 1]!)) return null;
  return { start, query };
}

/** The prompt with the mention replaced by the file's path, and the caret after
    it. The path is what agents read and what the transcript links. */
export function insertMention(text: string, caret: number, mention: FileMention, path: string) {
  // The rest of the word the caret stands in belongs to the mention too.
  const rest = text.slice(caret).match(/^[A-Za-z0-9_./-]+/)?.[0].length ?? 0;
  const after = text.slice(caret + rest);
  const before = text.slice(0, mention.start);
  // `./` lets a bare file name read as a path, in the transcript as well.
  const plain = path.includes('/') ? path : `./${path}`;
  const written = isPlainWorkspacePath(plain) ? plain : `\`${path}\``;
  const lead = before && !/[\s([{"'`“‘（「《]$/.test(before) ? ' ' : '';
  const inserted = `${lead}${written}${/^\s/.test(after) ? '' : ' '}`;
  return {
    prompt: `${before}${inserted}${after}`,
    caret: before.length + inserted.length + (/^\s/.test(after) ? 1 : 0),
  };
}

const fold = (value: string) => value.toLowerCase();
export const mentionFileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const mentionDirectory = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** Earlier results that still fit what is typed now, shown until the device answers. */
export function stillMatching(files: ComposerFileMatch[], query: string) {
  const needle = fold(query);
  const letters = [...needle];
  // The first row is what Enter takes, so the better matches lead here too.
  const rank = (path: string) => {
    const hay = fold(path);
    const run = hay.slice(hay.lastIndexOf('/') + 1).indexOf(needle);
    if (run >= 0) return run ? 1 : 0;
    if (hay.includes(needle)) return 2;
    let at = 0;
    for (const char of hay) if (char === letters[at]) at += 1;
    return at >= letters.length ? 3 : null;
  };
  return files.map(file => ({ file, rank: rank(file.path) }))
    .filter((entry): entry is { file: ComposerFileMatch; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.file);
}

/** The typed letters in the file name, for its highlight: a run when there is one. */
export function matchedNameRanges(name: string, query: string) {
  const needle = fold(query.slice(query.lastIndexOf('/') + 1));
  const hay = fold(name);
  if (!needle || hay.length !== name.length) return [];
  const run = hay.indexOf(needle);
  if (run >= 0) return [{ start: run, end: run + needle.length }];
  const ranges: Array<{ start: number; end: number }> = [];
  let from = 0;
  for (const char of needle) {
    const at = hay.indexOf(char, from);
    if (at < 0) return [];
    const last = ranges.at(-1);
    if (last && last.end === at) last.end = at + char.length;
    else ranges.push({ start: at, end: at + char.length });
    from = at + char.length;
  }
  return ranges;
}
