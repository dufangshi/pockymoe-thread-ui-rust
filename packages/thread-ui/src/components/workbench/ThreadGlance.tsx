import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { FileDiff, GitBranch } from 'lucide-react';
import type { ThreadGlanceDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { MiddleName } from '../copy/MiddleName';
import { placeMapTooltip } from '../threadMap/MapTooltip';
import { StatusMark } from '../StatusMark';
import { displayModelName } from '../timeline/TurnUsageInline';
import { lastSentence } from './lastSentence';

export type LoadThreadGlance = (key: string, status: string) => Promise<ThreadGlanceDto | null>;

/** What a thread's row leaves out: its branch, latest changes and model, and how
    its last answer ends. The same lines in the hover card and a phone's ⋯ menu. */
export function ThreadGlanceDetails({ glance }: { glance: ThreadGlanceDto }) {
  useI18n();
  const { branch, changes, model, reasoningEffort } = glance;
  const answer = glance.answer ? lastSentence(glance.answer) : '';
  return <>
    {branch || changes ? <div className="thread-glance-line">
      {branch ? <span className="thread-glance-branch"><GitBranch aria-hidden="true" /><MiddleName name={branch} /></span> : null}
      {changes ? <span className="thread-glance-changes" role="img" aria-label={translate('workbench.glanceChanges', { files: changes.changedFiles, added: changes.addedLines, removed: changes.removedLines })}>
        <FileDiff aria-hidden="true" />{translate('chat.changedFileCount', { count: changes.changedFiles })}
        {changes.addedLines ? <b data-kind="add">+{changes.addedLines}</b> : null}
        {changes.removedLines ? <b data-kind="remove">−{changes.removedLines}</b> : null}
      </span> : null}
    </div> : null}
    {model ? <div className="thread-glance-line">{displayModelName(model)}{reasoningEffort ? ` · ${reasoningEffort}` : ''}</div> : null}
    {answer ? <p className="thread-glance-answer">{answer}</p> : null}
  </>;
}

const OPEN_MS = 450;
/** Moving down the list after one card opened, the next follow at once. */
const WARM_MS = 400;

interface Shown { row: HTMLElement; key: string; title: string; place: string; status: string; label: string }
const read = (row: HTMLElement): Shown => {
  const mark = row.querySelector<HTMLElement>('.matter-status-dot, .thread-opening-ring');
  return { row, key: row.dataset.threadKey!, title: row.dataset.threadTitle ?? '', place: row.dataset.threadPlace ?? '',
    status: mark?.dataset.status ?? '', label: mark?.getAttribute('aria-label') ?? '' };
};

/**
 * One card for all thread rows (`data-thread-key`) in `root`: a pointer resting
 * on a row or keyboard focus opens it beside the list. It takes no pointer, so a
 * press always reaches the row, and closes with a press, a scroll, Esc or the
 * row going away. The rest of the workbench does not render with it.
 */
export function ThreadGlanceCards({ root, load }: { root: RefObject<HTMLElement | null>; load: LoadThreadGlance }) {
  useI18n();
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [glance, setGlance] = useState<{ key: string; value: ThreadGlanceDto | null } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    let timer = 0, warm = 0, warmUntil = 0, open = false, target: HTMLElement | null = null;
    const show = (row: HTMLElement) => { open = true; setGlance(null); setPosition(null); setShown(read(row)); };
    const close = () => {
      window.clearTimeout(timer);
      window.clearTimeout(warm);
      target = null;
      if (open) { open = false; warmUntil = performance.now() + WARM_MS; setShown(null); }
    };
    const enter = (row: HTMLElement, wait: number) => {
      if (target === row) return;
      close();
      target = row;
      const delay = performance.now() < warmUntil ? 60 : wait;
      // Asked for a little earlier, so the card usually opens complete; the host keeps the answer.
      warm = window.setTimeout(() => { const next = read(row); void loader.current(next.key, next.status).catch(() => null); }, delay / 3);
      timer = window.setTimeout(() => { if (row.isConnected && target === row) show(row); }, delay);
    };
    const rowOf = (node: EventTarget | null) => node instanceof Element ? node.closest<HTMLElement>('[data-thread-key]') : null;
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons) return;
      const row = rowOf(event.target);
      if (row && host.contains(row)) enter(row, OPEN_MS); else close();
    };
    const focus = (event: FocusEvent) => {
      const row = rowOf(event.target);
      if (row && row === event.target && row.matches(':focus-visible')) enter(row, OPEN_MS);
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    host.addEventListener('pointerover', over);
    host.addEventListener('pointerleave', close);
    host.addEventListener('focusin', focus);
    host.addEventListener('focusout', close);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('contextmenu', close, true);
    window.addEventListener('dragstart', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key, true);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(warm);
      host.removeEventListener('pointerover', over);
      host.removeEventListener('pointerleave', close);
      host.removeEventListener('focusin', focus);
      host.removeEventListener('focusout', close);
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('contextmenu', close, true);
      window.removeEventListener('dragstart', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key, true);
    };
  }, [root]);

  useEffect(() => {
    if (!shown) return;
    let current = true;
    void loader.current(shown.key, shown.status).catch(() => null).then((value) => { if (current) setGlance({ key: shown.key, value }); });
    shown.row.setAttribute('aria-describedby', id);
    return () => { current = false; shown.row.removeAttribute('aria-describedby'); };
  }, [shown, id]);

  useLayoutEffect(() => {
    if (!shown || !card.current) return;
    if (!shown.row.isConnected) { setShown(null); return; }
    const row = shown.row.getBoundingClientRect(), size = card.current.getBoundingClientRect();
    const next = placeMapTooltip(row, size, { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
    setPosition((previous) => previous?.x === next?.x && previous?.y === next?.y ? previous : next);
  }, [shown, glance]);

  if (!shown) return null;
  return createPortal(
    <div ref={card} id={id} role="tooltip" className="thread-graph-dialog thread-map-tip thread-glance" data-theme-effective={document.documentElement.dataset.themeEffective}
      style={{ left: position?.x ?? 0, top: position?.y ?? 0, visibility: position ? 'visible' : 'hidden' }}>
      <b className="thread-glance-title">{shown.title}</b>
      <div className="thread-glance-line">
        {shown.status ? <StatusMark status={shown.status} label="" /> : null}
        <span>{[shown.label, shown.place].filter(Boolean).join(' · ')}</span>
      </div>
      {glance?.key === shown.key && glance.value ? <ThreadGlanceDetails glance={glance.value} /> : null}
    </div>,
    document.body,
  );
}
