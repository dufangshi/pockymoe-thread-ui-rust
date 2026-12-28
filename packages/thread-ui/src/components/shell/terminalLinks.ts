import type { ILink, ILinkProvider, IMarker, Terminal } from 'xterm';
import { translate } from '../../i18n';
import { confirmAsync } from '../menu/confirmAsync';
import { relativeWorkspacePath } from '../workspacePaths';
import type { WorkspacePathResolver } from '../workspacePathLinks';
import { lineRange, lineStart, readTerminalLine } from './terminalText';

/** OSC 8 links are untrusted terminal output. Keep xterm's HTTP(S)-only policy. */
export async function activateTerminalLink(_event: MouseEvent, uri: string): Promise<void> {
  try {
    if (!['http:', 'https:'].includes(new URL(uri).protocol)) return;
  } catch { return; }
  if (await confirmAsync({
    title: translate('files.terminalOpenLinkTitle'),
    description: uri,
    confirmLabel: translate('files.terminalOpenLink'),
    tone: 'primary',
  })) {
    // Give native popup handlers the destination. xterm's default opens a blank
    // window first; hosts deny that window, so its later location assignment is lost.
    window.open(uri, '_blank', 'noopener,noreferrer');
  }
}

/** xterm activates a link for any button, and also when a drag that selected part
    of its text ends on it. Only a plain click opens one. */
export function isTerminalLinkClick(terminal: Pick<Terminal, 'hasSelection'>, event: MouseEvent) {
  return event.button === 0 && !terminal.hasSelection();
}

/** The workspace whose files a terminal's output names. */
export interface TerminalPaths {
  root: string;
  /** Whether a workspace-relative path exists; it bounds and caches its checks. */
  resolve: WorkspacePathResolver;
  open: (input: { path: string; line?: number }) => void;
}

/** The folder each part of the output was printed in, as far as the device told. */
export class TerminalFolders {
  /** The folder above the first move. */
  private first: string | null = null;
  private moves: { marker: IMarker; cwd: string }[] = [];

  /** A new or reattached terminal: its replayed output counts as printed here. */
  start(cwd: string | null) {
    for (const { marker } of this.moves) marker.dispose();
    this.first = cwd;
    this.moves = [];
  }

  /** The shell moved: what is written from now on is printed in `cwd`. */
  move(terminal: Terminal, cwd: string) {
    // In turn with the output that is still being parsed.
    terminal.write('', () => {
      const marker = terminal.registerMarker(0);
      if (marker) this.moves.push({ marker, cwd });
      this.forget();
    });
  }

  at(row: number): string | null {
    this.forget();
    let cwd = this.first;
    for (const move of this.moves) if (move.marker.line <= row) cwd = move.cwd;
    return cwd;
  }

  /** A move whose row dropped out of the scrollback covers all that is left. */
  private forget() {
    while (this.moves.length && (this.moves[0]!.marker.line < 0 || this.moves.length > 100)) this.first = this.moves.shift()!.cwd;
  }
}

interface TextLink { start: number; end: number }
export interface TextPath extends TextLink { path: string; line?: number }

const URL_PATTERN = /https?:\/\/[^\s"'<>`\u3000-\u303f\uff00-\uffef]+/gi;

/** Plain URLs in one line of output, without the punctuation of the sentence around them. */
export function findTextUrls(text: string): (TextLink & { url: string })[] {
  return [...text.matchAll(URL_PATTERN)].map(match => {
    let url = match[0].replace(/[.,;:!?*]+$/, '');
    for (const [open, close] of ['()', '[]', '{}'] as const) {
      while (url.endsWith(close) && url.split(close).length > url.split(open).length) url = url.slice(0, -1).replace(/[.,;:!?*]+$/, '');
    }
    return { start: match.index, end: match.index + url.length, url };
  });
}

const SEGMENT = '[\\p{L}\\p{N}_.@+-]+';
// A path, then the place as compilers, test runners, grep and Python write it:
// `:12`, `:12:5`, `#L12`, `(12,5)`, `", line 12`.
const PATH_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_.@+\\\\/:-])((?:[a-zA-Z]:[\\\\/]|[\\\\/])?${SEGMENT}(?:[\\\\/]${SEGMENT})*[\\\\/]?)`
  + '(?::(\\d+)(?::\\d+)?|#L(\\d+)|\\((\\d+)(?:,\\s?\\d+)?\\)|", line (\\d+))?', 'gu');
/** One line of output asks about at most this many names. */
const MAX_PATHS_PER_LINE = 24;
const MAX_LINE_LENGTH = 4000;

/** Text in one line of output that has the shape of a path: with a folder in it,
    or a file name with an extension. Whether it exists is another question. */
export function findTextPaths(text: string): TextPath[] {
  if (text.length > MAX_LINE_LENGTH) return [];
  const urls = findTextUrls(text);
  const found: TextPath[] = [];
  for (const match of text.matchAll(PATH_PATTERN)) {
    const place = match[2] ?? match[3] ?? match[4] ?? match[5];
    // Without a place after it, a trailing full stop ends the sentence.
    const path = place ? match[1]! : match[1]!.replace(/\.+$/, '');
    if (!path || path.length > 512 || !/\p{L}/u.test(path)) continue;
    if (!/[\\/]/.test(path) && !/\.[a-z]\w{0,11}$/i.test(path)) continue;
    if (urls.some(url => match.index < url.end && match.index + match[0].length > url.start)) continue;
    found.push({
      start: match.index,
      end: match.index + (place ? match[0].length : path.length),
      path,
      ...(place ? { line: Number(place) } : {}),
    });
    if (found.length === MAX_PATHS_PER_LINE) break;
  }
  return found;
}

/** The workspace files a path in the output may name, likeliest first: from the
    terminal's folder, then from the workspace; `git diff` puts a/ and b/ in front. */
export function terminalPathCandidates(path: string, root: string, cwd: string | null): string[] {
  const absolute = /^(?:[a-zA-Z]:)?[\\/]/.test(path);
  const folder = cwd ? relativeWorkspacePath(cwd, root) : null;
  const names = absolute ? [path] : [
    ...(folder ? [`${folder}/${path}`] : []),
    path,
    ...(/^[ab]\//.test(path) ? [path.slice(2)] : []),
  ];
  return [...new Set(names.map(name => relativeWorkspacePath(name, root)).filter((name): name is string => Boolean(name)))];
}

export interface TerminalPathProvider extends ILinkProvider {
  /** For a tap, which has no hover before it: the check of a path standing at this
      cell, or null when none does. Once it settles the link answers at once. */
  check: (cell: { x: number; y: number }) => Promise<void> | null;
}

/** Links for the files named in the output. xterm asks about one line at a time,
    the one under the pointer, so output that scrolls by costs nothing. */
export function terminalPathProvider(
  terminal: Terminal,
  paths: () => TerminalPaths | undefined,
  folders: TerminalFolders,
): TerminalPathProvider {
  let checked: { key: string; at: number; paths: TextPath[] } | null = null;
  let asked = 0;
  const known = (key: string) => (checked?.key === key && Date.now() - checked.at < 2000 ? checked.paths : null);
  const source = (row: number) => {
    const files = paths();
    return files ? { paths: files, cwd: folders.at(lineStart(terminal.buffer.active, row)) } : null;
  };
  const verify = async (text: string, found: TextPath[], { paths, cwd }: { paths: TerminalPaths; cwd: string | null }) => {
    const existing = (await Promise.all(found.map(async link => {
      for (const path of terminalPathCandidates(link.path, paths.root, cwd)) {
        if (await paths.resolve(path).catch(() => false)) return { ...link, path };
      }
      return null;
    }))).filter(link => link !== null);
    checked = { key: `${cwd ?? ''}\n${text}`, at: Date.now(), paths: existing };
    return existing;
  };
  return {
    provideLinks(row, callback) {
      // A slower answer for a line the pointer has left would replace the new one's.
      const request = asked += 1;
      const from = source(row - 1);
      const line = from && readTerminalLine(terminal.buffer.active, row - 1);
      const found = line ? findTextPaths(line.text) : [];
      if (!from || !line || !found.length) { callback(undefined); return; }
      const answer = (paths: TextPath[]) => {
        if (request !== asked) return;
        callback(paths.length ? paths.map((link): ILink => ({
          range: lineRange(line, link.start, link.end),
          text: line.text.slice(link.start, link.end),
          activate: event => {
            if (isTerminalLinkClick(terminal, event)) from.paths.open({ path: link.path, ...(link.line ? { line: link.line } : {}) });
          },
        })) : undefined);
      };
      const settled = known(`${from.cwd ?? ''}\n${line.text}`);
      if (settled) answer(settled);
      else void verify(line.text, found, from).then(answer);
    },
    check({ x, y }) {
      const from = source(y);
      if (!from) return null;
      const line = readTerminalLine(terminal.buffer.active, y);
      const at = line.cells.findIndex(cell => cell.y === y && x >= cell.x && x < cell.x + cell.width);
      const covers = (link: TextLink) => at >= link.start && at < link.end;
      const found = findTextPaths(line.text);
      if (at < 0 || !found.some(covers)) return null;
      const settled = known(`${from.cwd ?? ''}\n${line.text}`);
      if (settled) return settled.some(covers) ? Promise.resolve() : null;
      return verify(line.text, found, from).then(() => undefined);
    },
  };
}

/** Links for URLs printed as plain text; OSC 8 links have xterm's own provider. */
export function terminalUrlProvider(terminal: Terminal): ILinkProvider {
  return {
    provideLinks(row, callback) {
      const line = readTerminalLine(terminal.buffer.active, row - 1);
      const urls = findTextUrls(line.text);
      callback(urls.length ? urls.map(link => ({
        range: lineRange(line, link.start, link.end),
        text: link.url,
        activate: event => { if (isTerminalLinkClick(terminal, event)) void activateTerminalLink(event, link.url); },
      })) : undefined);
    },
  };
}
