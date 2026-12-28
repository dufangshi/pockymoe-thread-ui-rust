import { translate, useI18n } from '../i18n';
import { Plus } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { diffTokenColor, diffWordMarks, markTokens } from './diff/wordMarks';
import type { HighlighterCore } from 'shiki/core';
import { getGraphChatHighlighter } from './graph-chat/graphChatShiki';
import { languageForPath } from './graph-workspace/workspaceTree';
import { LineNote, LineNoteEditor } from './quotes/LineNote';
import { notesAtLine, useQuoteNotes } from './quotes/quoteNotes';
import { useQuoteScope } from './quotes/QuoteScope';
import { useAppShellNav } from '../app-shell/AppShellNavContext';

type CommentedLines = { path: string; side: 'old' | 'new'; start: number; end: number };

/** `compact` hides file headers: the caller names a single file, and several
    files get one short label each. Headers still select the highlighter.
    With `quotePath` (the file, unless the headers name several) the lines take
    comments, as in the Git panel, where the pane has a composer for them. */
export function DiffDetail({ text, compact = false, formatPath, quotePath }: { text: string; compact?: boolean; formatPath?: (path: string) => string; quotePath?: string }) {
  useI18n();
  const scope = useQuoteScope();
  const { connected, notes } = useQuoteNotes(quotePath === undefined ? null : scope?.notes);
  const quoting = quotePath !== undefined && connected;
  const [highlighter, setHighlighter] = useState<HighlighterCore | null>(null);
  const theme = useAppShellNav()?.effectiveTheme ?? (document.documentElement.dataset.themeEffective === 'light' ? 'light' : 'dark');
  useEffect(() => {
    let active = true;
    void getGraphChatHighlighter().then(value => { if (active) setHighlighter(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const rows = useMemo(() => {
    let oldLine = 0, newLine = 0, path = '', inHunk = false;
    const lines = text.split('\n');
    // "--- a" followed by "+++ b" is a file header; inside a hunk "--- x" is a removed "-- x".
    const header = (index: number) => {
      const line = lines[index]!;
      return line.startsWith('diff ') || line.startsWith('index ')
        || (line.startsWith('--- ') && lines[index + 1]?.startsWith('+++ '))
        || (line.startsWith('+++ ') && lines[index - 1]?.startsWith('--- '));
    };
    const files = new Set(lines.filter((line, index) => line.startsWith('+++ ') && header(index)));
    return lines.flatMap((line, index) => {
      if (header(index)) {
        inHunk = false;
        if (line.startsWith('+++ ')) path = line.slice(4).replace(/^b\//, '');
        if (compact) {
          return line.startsWith('+++ ') && files.size > 1
            ? [{ line, path, kind: 'file', code: formatPath ? formatPath(path) : path, oldNumber: null, newNumber: null, tokens: undefined }]
            : [];
        }
      }
      const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (hunk) { oldLine = Number(hunk[1]); newLine = Number(hunk[2]); inHunk = true; }
      const kind = !hunk && inHunk ? (line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : line.startsWith(' ') ? 'context' : 'meta') : 'meta';
      const code = kind === 'meta' ? line : line.slice(1);
      const oldNumber = kind === 'remove' || kind === 'context' ? oldLine++ : null;
      const newNumber = kind === 'add' || kind === 'context' ? newLine++ : null;
      const language = languageForPath(path);
      const lang = language && highlighter?.getLoadedLanguages().includes(language) ? language : 'text';
      const tokens = kind !== 'meta' ? highlighter?.codeToTokens(code, { lang, theme: theme === 'light' ? 'github-light-default' : 'ayu-dark' }).tokens[0] : undefined;
      return [{ line, path: files.size > 1 ? path : '', kind, code, oldNumber, newNumber, tokens }];
    });
  }, [text, highlighter, theme, compact, formatPath]);
  const marks = useMemo(() => diffWordMarks(rows,
    row => row.kind === 'add' || row.kind === 'remove' ? row.kind : row.line.startsWith('\\') ? 'note' : null, row => row.code), [rows]);
  // A new file has no old lines; its empty number column is dropped.
  const oldColumn = rows.some(row => row.oldNumber !== null);
  const pathOf = (row: typeof rows[number]) => row.path ? formatPath ? formatPath(row.path) : row.path : quotePath ?? '';
  const pre = useRef<HTMLPreElement>(null);
  const [composing, setComposing] = useState<CommentedLines | null>(null);
  // Kept while the reader looks at another line, and gone once added or cancelled.
  const draft = useRef('');
  const last = useRef<CommentedLines | null>(null);
  // One Tab stop for the whole diff; ↑/↓ move between its lines.
  const [stop, setStop] = useState(-1);
  const numbered = (row: typeof rows[number]) => row.oldNumber !== null || row.newNumber !== null;
  const firstStop = rows[stop] && numbered(rows[stop]) ? stop : rows.findIndex(numbered);
  const button = (index: number) => pre.current?.querySelector<HTMLElement>(`[data-row="${index}"] > .thread-diff-add`);
  const open = (index: number, extend: boolean) => {
    const row = rows[index];
    if (!row || !numbered(row)) return;
    const side = row.kind === 'remove' ? 'old' : 'new';
    const line = (side === 'old' ? row.oldNumber : row.newNumber)!;
    const path = pathOf(row);
    const from = extend && last.current?.path === path && last.current.side === side ? last.current.start : line;
    const lines = { path, side, start: Math.min(from, line), end: Math.max(from, line) } as const;
    if (!extend) last.current = lines;
    setStop(index);
    setComposing(lines);
  };
  const lineOf = (row: typeof rows[number], side: 'old' | 'new') => side === 'old' ? row.kind === 'remove' ? row.oldNumber : null : row.newNumber;
  const within = (row: typeof rows[number], lines: CommentedLines) => {
    const line = lineOf(row, lines.side);
    return line !== null && line >= lines.start && line <= lines.end && pathOf(row) === lines.path;
  };
  const endRow = composing ? rows.findLastIndex(row => within(row, composing)) : -1;
  const finish = () => { draft.current = ''; setComposing(null); button(endRow)?.focus({ preventScroll: true }); };
  const add = (comment: string) => {
    if (!composing) return;
    const quoted = scope?.insert({
      path: composing.path, startLine: composing.start, endLine: composing.end, ...(composing.side === 'old' ? { side: 'old' } : {}),
      text: rows.filter(row => within(row, composing)).map(row => row.code).join('\n'),
      ...(comment.trim() ? { comment: comment.trim() } : {}), from: 'user', turn: null, turnId: null, itemId: null,
    }, { keepFocus: true });
    if (quoted) finish();
  };
  const press = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (!target.closest('.thread-diff-add, .thread-diff-number')) return;
    open(Number(target.closest<HTMLElement>('[data-row]')?.dataset.row), event.shiftKey);
  };
  const move = (event: KeyboardEvent<HTMLElement>) => {
    if (!(event.target as Element).matches('.thread-diff-add') || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    for (let index = firstStop + step; index >= 0 && index < rows.length; index += step) {
      if (!numbered(rows[index]!)) continue;
      setStop(index);
      button(index)?.focus();
      return;
    }
  };
  return <pre ref={pre} className="thread-diff" aria-label={translate("files.fileChanges")} data-highlighted={Boolean(highlighter)} data-quoting={quoting || undefined}
    {...(quoting ? { onClick: press, onKeyDown: move } : {})}>
    {rows.map((row, index) => {
      const line = row.kind === 'remove' ? row.oldNumber : row.newNumber;
      const own = quoting && line !== null && notes.length ? notesAtLine(notes, pathOf(row), row.kind === 'remove' ? 'old' : 'new', line, row.code) : [];
      return <Fragment key={index}>
        <div className={`thread-diff-line is-${row.kind}`} data-row={quoting ? index : undefined} data-quoting={composing && within(row, composing) || undefined}>
          {quoting && line !== null ? <button type="button" className="thread-diff-add" tabIndex={index === firstStop ? 0 : -1} aria-label={translate('chat.lineNoteAdd', { line })} title={translate('chat.lineNoteAdd', { line })}><Plus aria-hidden="true" /></button> : null}
          {oldColumn ? <span className="thread-diff-number">{row.oldNumber}</span> : null}<span className="thread-diff-number">{row.newNumber}</span>
          <span className="thread-diff-sign">{row.kind === 'add' ? '+' : row.kind === 'remove' ? '−' : ' '}</span>
          <code>{row.tokens || marks.has(index) ? markTokens<{ content: string; color?: string }>(row.tokens ?? [{ content: row.code }], marks.get(index)).map(({ content, marked, token }, i) => <span key={i}
            {...(marked ? { className: 'diff-word', 'data-side': row.kind } : {})}
            style={{ color: theme === 'light' || row.kind !== 'context' ? diffTokenColor(token.color, marked) : token.color }}>{content}</span>) : row.code}</code>
        </div>
        {own.length || index === endRow ? <div className="line-notes">
          {own.map(note => <LineNote key={note.id} note={note} />)}
          {index === endRow && composing ? <LineNoteEditor key="editor" comment={draft.current} label={translate('chat.lineNoteAdd', { line: composing.end })} saveLabel={translate('chat.lineNoteSave')}
            onDraft={value => { draft.current = value; }} onSave={add} onCancel={finish} /> : null}
        </div> : null}
      </Fragment>;
    })}
  </pre>;
}
