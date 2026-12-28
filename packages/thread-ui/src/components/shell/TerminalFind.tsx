import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { IMarker, Terminal } from 'xterm';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { translate, useI18n } from '../../i18n';
import { matchesModKey } from '../shortcuts';
import { findInTerminal, matchNear, TERMINAL_FIND_LIMIT, type TerminalMatch } from './findInTerminal';

/** Output that keeps coming is searched again at most this often. */
const SEARCH_AGAIN_MS = 200;

/** In a pane too narrow to show a line beside the bar, it goes below output that
    leaves room there, so the first rows are not hidden with nothing to scroll. */
const NARROW_PANE = 480;
const BAR_ROOM = 60;
export function findBarBelow({ cols, rows, buffer }: Pick<Terminal, 'cols' | 'rows' | 'buffer'>, host: { clientWidth: number; clientHeight: number }) {
  const { type, baseY, cursorY } = buffer.active;
  return type === 'normal' && cols > 0 && host.clientWidth < NARROW_PANE && baseY === 0
    && (rows - 1 - cursorY) * (host.clientHeight / rows) >= BAR_ROOM;
}

interface Mark { key: string; left: number; top: number; width: number; height: number; current: boolean }

/** Find in the terminal's output: a bar in the pane's corner, and marks over the
    matches on screen. The marks lie over xterm, so finding never touches its
    selection (Ctrl+C keeps interrupting) and long scrollbacks draw only what shows. */
export function TerminalFind({ terminal, host, request, initialQuery, onQuery, onClose }: {
  terminal: Terminal;
  host: HTMLElement;
  /** Changes when find is asked for again: the field takes focus, its text selected. */
  request: number;
  initialQuery: string;
  onQuery: (query: string) => void;
  /** `keyboard`: the way out was Esc, so the terminal gets focus back. */
  onClose: (keyboard: boolean) => void;
}) {
  useI18n();
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<{ matches: TerminalMatch[]; more: boolean; index: number }>({ matches: [], more: false, index: -1 });
  const [marks, setMarks] = useState<Mark[]>([]);
  const [below, setBelow] = useState(() => findBarBelow(terminal, host));
  const input = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const foundRef = useRef(found);
  // Where the reader stands. A marker follows its row while old lines drop out.
  const place = useRef<{ marker: IMarker | undefined; row: number; x: number } | null>(null);

  const draw = useCallback(() => {
    const screen = host.querySelector<HTMLElement>('.xterm-screen');
    if (!screen || !terminal.cols || !terminal.rows) return;
    const outer = host.getBoundingClientRect(), inner = screen.getBoundingClientRect();
    const width = inner.width / terminal.cols, height = inner.height / terminal.rows;
    const top = terminal.buffer.active.viewportY;
    const next: Mark[] = [];
    foundRef.current.matches.forEach((match, index) => {
      if (match.at(-1)!.y < top || match[0]!.y >= top + terminal.rows) return;
      for (const span of match) {
        if (span.y < top || span.y >= top + terminal.rows) continue;
        next.push({
          key: `${span.y - top}:${span.x}`, current: index === foundRef.current.index,
          left: inner.left - outer.left + span.x * width, top: inner.top - outer.top + (span.y - top) * height,
          width: span.width * width, height,
        });
      }
    });
    setMarks(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [host, terminal]);

  const stand = useCallback((next: typeof found, reveal: boolean) => {
    foundRef.current = next;
    setFound(next);
    place.current?.marker?.dispose();
    place.current = null;
    const span = next.matches[next.index]?.[0];
    if (span) {
      const { baseY, cursorY, viewportY } = terminal.buffer.active;
      place.current = { marker: terminal.registerMarker(span.y - baseY - cursorY), row: span.y, x: span.x };
      // A match on the rows behind this bar is not in view either.
      const behind = findBarBelow(terminal, host) ? 0 : ((bar.current?.getBoundingClientRect().bottom ?? 0) - host.getBoundingClientRect().top) / (host.clientHeight / terminal.rows || 1);
      if (reveal && (span.y < viewportY + behind || span.y >= viewportY + terminal.rows)) {
        terminal.scrollToLine(Math.max(0, span.y - Math.floor(terminal.rows / 2)));
      }
    }
    draw();
  }, [draw, host, terminal]);

  const search = useCallback((text: string, reveal: boolean) => {
    const buffer = terminal.buffer.active;
    const { matches, more } = findInTerminal(buffer, text);
    setBelow(findBarBelow(terminal, host));
    const at = place.current;
    const row = at ? (at.marker && at.marker.line >= 0 ? at.marker.line : at.row) : buffer.viewportY + terminal.rows - 1;
    stand({ matches, more, index: matchNear(matches, row, at?.x) }, reveal);
  }, [host, stand, terminal]);

  const step = (by: 1 | -1) => {
    const { matches, more, index } = foundRef.current;
    if (matches.length) stand({ matches, more, index: (index + by + matches.length) % matches.length }, true);
  };

  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [request]);

  useEffect(() => { search(query, true); }, [query, search]);

  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(() => {
    let timer: number | null = null;
    let resized: number | undefined;
    let frame = 0;
    const later = () => {
      timer ??= window.setTimeout(() => { timer = null; search(queryRef.current, false); }, SEARCH_AGAIN_MS);
    };
    // Every scroll and every changed row ends in a render.
    const redraw = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };
    const listeners = [
      terminal.onWriteParsed(later),
      terminal.buffer.onBufferChange(later),
      terminal.onRender(redraw),
      // New columns wrap the lines anew. The current match stays in view, also
      // where the pane then scrolls to its newest line (a phone's keyboard opening).
      terminal.onResize(() => {
        window.clearTimeout(resized);
        resized = window.setTimeout(() => search(queryRef.current, true), 0);
      }),
    ];
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.clearTimeout(resized);
      cancelAnimationFrame(frame);
      for (const listener of listeners) listener.dispose();
      place.current?.marker?.dispose();
      place.current = null;
    };
  }, [draw, search, terminal]);

  const { matches, more, index } = found;
  const count = !query ? '' : matches.length
    ? `${index + 1}/${more ? `${TERMINAL_FIND_LIMIT}+` : matches.length}`
    : translate('files.terminalFindNone');
  return (
    <>
      <div className="terminal-find-marks" aria-hidden="true">
        {marks.map(mark => <span key={mark.key} className={mark.current ? 'is-current' : undefined}
          style={{ left: mark.left, top: mark.top, width: mark.width, height: mark.height }} />)}
      </div>
      <div ref={bar} className={`terminal-find${below ? ' is-below' : ''}`} role="search" aria-label={translate('files.terminalFind')} data-native-find
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose(true);
          } else if (matchesModKey(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
            event.preventDefault();
            input.current?.focus();
            input.current?.select();
          }
        }}>
        <input ref={input} type="text" value={query} maxLength={200} spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="search"
          aria-label={translate('files.terminalFindPlaceholder')} placeholder={translate('files.terminalFindPlaceholder')}
          onChange={event => { setQuery(event.target.value); onQuery(event.target.value); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            // The newest output is at the bottom, so Enter goes up through it.
            const by = event.key === 'ArrowUp' || (event.key === 'Enter' && !event.shiftKey) ? -1
              : event.key === 'ArrowDown' || event.key === 'Enter' ? 1 : null;
            if (by === null) return;
            event.preventDefault();
            step(by);
          }} />
        <span className="terminal-find-count" role="status">{count}</span>
        <button type="button" className="terminal-icon-button" aria-label={translate('files.terminalFindPrevious')}
          title={`${translate('files.terminalFindPrevious')} (Enter)`} disabled={!matches.length}
          onMouseDown={event => event.preventDefault()} onClick={() => step(-1)}><ChevronUp size={16} /></button>
        <button type="button" className="terminal-icon-button" aria-label={translate('files.terminalFindNext')}
          title={`${translate('files.terminalFindNext')} (Shift+Enter)`} disabled={!matches.length}
          onMouseDown={event => event.preventDefault()} onClick={() => step(1)}><ChevronDown size={16} /></button>
        <button type="button" className="terminal-icon-button" aria-label={translate('files.terminalFindClose')}
          title={`${translate('files.terminalFindClose')} (Esc)`} onClick={() => onClose(false)}><X size={16} /></button>
      </div>
    </>
  );
}
