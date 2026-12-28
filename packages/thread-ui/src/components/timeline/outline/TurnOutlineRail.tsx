import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { translate, useI18n } from '../../../i18n';
import { ErrorMark } from '../../copy/ErrorMark';
import { StatusMark } from '../../StatusMark';
import { formatMessageTimestamp } from '../../threadPresentation';
import { currentOutlineKey, outlineEntryLabel, outlineEntryMark, outlineEntryText, outlineTicks, type OutlineEntry } from './outlineModel';

/** Room for ticks and a pointer to aim at them; touch and phones use the list. */
const RAIL = '(min-width: 640px) and (hover: hover) and (pointer: fine)';
const subscribe = (change: () => void) => {
  const query = window.matchMedia?.(RAIL);
  query?.addEventListener?.('change', change);
  return () => query?.removeEventListener?.('change', change);
};
export const useOutlineRail = () => useSyncExternalStore(subscribe, () => Boolean(window.matchMedia?.(RAIL).matches), () => false);

const PITCH = 7;
const PITCH_MAX = 13;
const OPEN_MS = 90;
const CLOSE_MS = 140;

/**
 * Ticks along the conversation's left edge, one per prompt, over its margin (it
 * takes no width). Pointing at one or moving to it with the arrow keys shows
 * the prompt; pressing goes there. More prompts than ticks: each tick stands
 * for a few, listed on its card.
 */
export function TurnOutlineRail({ entries, bottom, onJump }: {
  entries: readonly OutlineEntry[];
  /** What the composer covers of the conversation's height. */
  bottom: number;
  onJump: (entry: OutlineEntry) => Promise<void>;
}) {
  useI18n();
  const rail = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const timer = useRef(0);
  const container = useCallback(() => rail.current?.parentElement?.querySelector<HTMLElement>('[data-testid="thread-scroll-container"]') ?? null, []);

  useLayoutEffect(() => {
    const node = rail.current;
    if (!node) return;
    setHeight(node.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = container();
    if (!node) return;
    let frame = 0;
    const read = () => { frame = 0; const key = currentOutlineKey(node, entries); if (key) setCurrent(key); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(read); };
    schedule();
    node.addEventListener('scroll', schedule, { passive: true });
    return () => { cancelAnimationFrame(frame); node.removeEventListener('scroll', schedule); };
  }, [container, entries]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ticks = useMemo(() => outlineTicks(entries.length, height, PITCH), [entries.length, height]);
  const pitch = Math.min(PITCH_MAX, Math.max(PITCH, height / Math.max(1, ticks.length)));
  const at = (key: string | null) => key === null ? -1 : entries.findIndex((entry) => entry.key === key);
  const activeAt = at(active);
  const currentAt = at(current);
  const tickOf = (index: number) => ticks.findIndex((tick) => index >= tick.from && index < tick.to);
  const activeTick = activeAt < 0 ? -1 : tickOf(activeAt);
  const currentTick = currentAt < 0 ? ticks.length - 1 : tickOf(currentAt);
  const focusTick = activeTick >= 0 ? activeTick : currentTick;

  const show = (index: number, now = false) => {
    window.clearTimeout(timer.current);
    const key = entries[index]?.key ?? null;
    if (now || active !== null) setActive(key);
    else timer.current = window.setTimeout(() => setActive(key), OPEN_MS);
  };
  const hide = (delay = CLOSE_MS) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setActive(null); setError(null); }, delay);
  };
  const jump = (index: number) => {
    const entry = entries[index];
    if (!entry || busy) return;
    setBusy(entry.key);
    setError(null);
    // There now: the card would cover what was asked for.
    void onJump(entry).then(() => { setCurrent(entry.key); hide(0); }, (caught: unknown) => {
      setActive(entry.key);
      setError({ key: entry.key, message: caught instanceof Error ? caught.message : String(caught) });
    }).finally(() => setBusy(null));
  };
  const focus = (index: number) => {
    const next = Math.max(0, Math.min(entries.length - 1, index));
    show(next, true);
    rail.current?.querySelectorAll<HTMLButtonElement>('.turn-outline-tick')[tickOf(next)]?.focus({ preventScroll: true });
  };
  const key = (event: KeyboardEvent) => {
    const from = activeAt >= 0 ? activeAt : currentAt < 0 ? entries.length - 1 : currentAt;
    const next = event.key === 'ArrowUp' ? from - 1 : event.key === 'ArrowDown' ? from + 1
      : event.key === 'PageUp' ? from - 10 : event.key === 'PageDown' ? from + 10
      : event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : null;
    if (next !== null) { event.preventDefault(); focus(next); return; }
    if (event.key === 'Escape' && active !== null) { event.stopPropagation(); hide(0); }
  };

  const tick = ticks[activeTick];
  const shown = activeAt >= 0 ? entries[activeAt]! : null;
  const y = (activeTick + 0.5) * pitch + Math.max(0, (height - ticks.length * pitch) / 2);
  const mark = shown ? outlineEntryMark(shown) : null;
  const label = shown ? outlineEntryLabel(shown) : null;
  return (
    <nav ref={rail} className="turn-outline" aria-label={translate('chat.outline')} style={{ bottom }} onKeyDown={key}
      onPointerLeave={() => hide()} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) hide(0); }}>
      <div className="turn-outline-ticks">
        {height > 0 ? ticks.map((range, position) => {
          const first = entries[position === activeTick ? activeAt : range.from]!;
          return (
            <button key={range.from} type="button" className="turn-outline-tick" style={{ height: pitch }}
              tabIndex={position === focusTick ? 0 : -1}
              data-current={position === currentTick || undefined} data-active={position === activeTick || undefined}
              data-added={(range.to - range.from === 1 && first.added) || undefined}
              aria-current={position === currentTick ? 'location' : undefined}
              aria-busy={(busy !== null && at(busy) >= range.from && at(busy) < range.to) || undefined}
              aria-label={outlineEntryText(first)}
              onPointerEnter={() => show(range.from)}
              onFocus={(event) => { if (event.currentTarget.matches(':focus-visible') && position !== activeTick) show(position === currentTick && currentAt >= 0 ? currentAt : range.from, true); }}
              onClick={() => jump(position === activeTick ? activeAt : range.from)} />
          );
        }) : null}
      </div>
      {shown && tick ? (
        <div ref={card} className="turn-outline-card" data-align={y < height * 0.3 ? 'start' : y > height * 0.7 ? 'end' : 'center'} style={{ top: y }}
          onPointerEnter={() => window.clearTimeout(timer.current)}>
          <div className="turn-outline-card-body">
            {tick.to - tick.from > 1 ? <ul className="turn-outline-card-list">
              {entries.slice(tick.from, tick.to).map((entry, offset) => (
                <li key={entry.key}><button type="button" tabIndex={-1} data-active={entry === shown || undefined}
                  onPointerEnter={() => show(tick.from + offset, true)} onClick={() => jump(tick.from + offset)}>{outlineEntryText(entry)}</button></li>
              ))}
            </ul> : <p className="turn-outline-card-text">{outlineEntryText(shown)}</p>}
            <div className="turn-outline-card-meta">
              {mark ? <StatusMark status={mark.status} label={mark.label} /> : null}
              {label ? <span className="turn-outline-card-label">{label}</span> : null}
              {shown.at ? <span>{formatMessageTimestamp(shown.at)}</span> : null}
              {busy === shown.key ? <span role="status">{translate('chat.outlineLoading')}</span> : null}
              {error?.key === shown.key ? <ErrorMark message={error.message} onRetry={() => jump(activeAt)} /> : null}
            </div>
          </div>
        </div>
      ) : null}
    </nav>
  );
}
