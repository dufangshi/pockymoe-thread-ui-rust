import { StatusMark } from '../StatusMark';
import { isAwaited, useAwaitingReader } from '../requests/awaitingReader';
import { AnsweredRequest } from '../requests/AnsweredRequest';
import { useItemApprovals } from '../requests/answeredRequests';
import { AutoReviewMark, AutoReviewNote } from '../requests/AutoReview';
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BellRing, Bot, ChevronRight, GitBranch, Maximize2 } from 'lucide-react';
import { CopyButton } from '../copy/CopyButton';
import { ErrorMark } from '../copy/ErrorMark';
import { usePersistedBoolean, usePersistedChoice } from './readingStateContext';

import type { ThreadHistoryItemDetailDto, ThreadHistoryItemDto, ThreadTurnActivitySegmentDto, ThreadTurnChangedFileDto } from '@pockymoe/shared';

import { getLocale, translate, useI18n } from '../../i18n';
import { formatFileSize } from '../attachments/attachmentFiles';
import { changePath, useFileChanges, type FileChangesLink } from '../changes/fileChanges';
import { DiffDetail } from '../DiffDetail';
import { GraphChatLinkifiedPlainText } from '../graph-chat/GraphChatMessageBody';
import {
  activityFromItems,
  activityParts,
  segmentCounts,
  segmentDuration,
  compactDuration,
  itemsDuration,
  logStatus,
  toolResultText,
  type ActivityPart,
} from './activity';
import { Collapse } from './Collapse';
import { ActivityCount, countedPart } from './ActivityCount';
import { handlesSubagent, SubagentWorkContext, useSubagent, useSubagentWork, withSubagentWork, type SubagentInfo, type SubagentWork } from './subagents';
import { useVisibleClock } from '../../visibleClock';

/* The transcript log: a run of agent operations folds into one summary line
   ("6 commands · edited 2 files +64 −3 · 38s"); opened, each operation is one
   row with a glyph, and a row opens its output, or its diff, in place. Details
   are loaded on demand and cached per item. */

type DetailLoader = (itemId: string) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;

export interface TranscriptLogActions {
  loadDetail?: DetailLoader | undefined;
  workspaceRoot?: string | undefined;
  /** The floating viewer for a whole output or diff. */
  openText: (title: string, text: string, kind?: string) => void;
  /** Keeps the control the reader used in place while what it toggles resizes. */
  anchor?: ((element?: Element | null) => void) | undefined;
  /** Sends a failed turn's prompt again (TurnFailureNote's Retry). */
  retryPrompt?: ((prompt: string) => Promise<unknown> | unknown) | undefined;
  /** The thread's uncommitted changes, and the way to one of them. */
  fileChanges?: FileChangesLink | undefined;
}

export const TranscriptLogContext = createContext<TranscriptLogActions | null>(null);

const LOG_KINDS = new Set<ThreadHistoryItemDto['kind']>([
  'commandExecution', 'fileChange', 'fileRead', 'webSearch', 'toolCall', 'agentToolCall', 'skillToolCall', 'reasoning',
]);

/** A background task or native sub-agent waking the agent with its report. */
export const isWakeItem = (item: ThreadHistoryItemDto) => item.origin === 'nativeTaskNotification';

/** Items the log draws as rows; anything else keeps its own component. Wakes are
    rows too: in the run of work around them, counted, never a line each. */
export function isLogItem(item: ThreadHistoryItemDto) {
  if (isWakeItem(item)) return true;
  return LOG_KINDS.has(item.kind) && item.origin !== 'nativeBackgroundWait';
}

const wakeFailed = (item: ThreadHistoryItemDto) => ['failed', 'failure', 'error', 'errored'].includes(String(item.taskStatus ?? item.status ?? '').toLowerCase());

/** A wake as a row: its bell, what woke it, and its report when opened. */
function WakeRow({ item }: { item: ThreadHistoryItemDto }) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  const [open, setOpen] = usePersistedBoolean('logItemChoices', `wake:${item.id}`, false);
  const failed = wakeFailed(item);
  const label = translate(failed ? 'chat.backgroundTaskFailed' : 'chat.backgroundAwakened');
  return (
    <div className="tlog-row" data-kind="wake" data-log-item-id={item.id} data-status={failed ? 'failed' : 'done'} data-open={open || undefined}>
      <div className="tlog-row-line">
        <button type="button" className="tlog-row-head" aria-expanded={open} onClick={(event) => { actions?.anchor?.(event.currentTarget); setOpen(!open); }} title={item.text}>
          <ChevronRight className="tlog-chev tlog-row-chev" aria-hidden="true" />
          <BellRing className="tlog-glyph tlog-wake-icon" aria-hidden="true" />
          <span className={`tlog-wake-label${failed ? ' is-failed' : ''}`}>{label}</span>
          <span className="tlog-title">{item.text}</span>
        </button>
      </div>
      <Collapse open={open}>
        <div className="tlog-detail tlog-wake-detail">
          {item.text ? <div><GraphChatLinkifiedPlainText text={item.text} /></div> : null}
          {item.detailText ? <div><GraphChatLinkifiedPlainText text={item.detailText} /></div> : null}
        </div>
      </Collapse>
    </div>
  );
}

/** Wakes in a row are one line, "Woken 3 times"; opened, it lists each. */
function WakeBatch({ items }: { items: ThreadHistoryItemDto[] }) {
  const actions = useContext(TranscriptLogContext);
  const [open, setOpen] = usePersistedBoolean(
    'logItemChoices',
    items[0]?.id ? `wakes:${items[0].id}` : undefined,
    false,
  );
  const failed = items.filter(wakeFailed).length;
  return (
    <div className="tlog-row" data-kind="wake" data-batch="true" data-open={open || undefined}>
      <div className="tlog-row-line">
        <button type="button" className="tlog-row-head" aria-expanded={open} onClick={(event) => { actions?.anchor?.(event.currentTarget); setOpen((value) => !value); }}>
          <ChevronRight className="tlog-chev tlog-row-chev" aria-hidden="true" />
          <BellRing className="tlog-glyph tlog-wake-icon" aria-hidden="true" />
          <span className="tlog-title">{translate('chat.wakeCount', { count: items.length })}</span>
          {failed ? <span className="tlog-tag is-failed">{translate('chat.logFailed', { count: failed })}</span> : null}
        </button>
      </div>
      <Collapse open={open}><div className="tlog-batch">{items.map((item) => <WakeRow key={item.id} item={item} />)}</div></Collapse>
    </div>
  );
}

const GLYPH: Partial<Record<ThreadHistoryItemDto['kind'], string>> = {
  commandExecution: '$',
  fileChange: '±',
  fileRead: '→',
  webSearch: '?',
  toolCall: '◇',
  skillToolCall: '✦',
  agentToolCall: '»',
  reasoning: '∴',
};

const DEFERRED_KINDS = new Set<ThreadHistoryItemDto['kind']>(['commandExecution', 'fileChange']);
const detailCache = new WeakMap<DetailLoader, Map<string, Promise<string>>>();
// Outputs can be large; keep the most recently opened ones.
const DETAIL_CACHE_SIZE = 120;

function useItemDetail(item: ThreadHistoryItemDto, enabled: boolean) {
  const actions = useContext(TranscriptLogContext);
  const loader = actions?.loadDetail;
  const inline = item.detailText?.trim() ? item.detailText : null;
  const loadable = Boolean(loader && !inline && (item.hasDeferredDetail || DEFERRED_KINDS.has(item.kind)));
  const key = `${item.id}:${item.status ?? ''}`;
  const live = logStatus(item.status) === 'running';
  const [state, setState] = useState<{ key: string; text?: string; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !loadable || !loader) return;
    let active = true;
    let cache = detailCache.get(loader);
    if (!cache) {
      cache = new Map();
      detailCache.set(loader, cache);
    }
    let pending = live ? undefined : cache.get(key);
    if (!pending) {
      const request = Promise.resolve().then(() => loader(item.id)).then((detail) => detail.text);
      pending = request;
      if (!live) {
        cache.set(key, request);
        if (cache.size > DETAIL_CACHE_SIZE) cache.delete(cache.keys().next().value!);
        request.catch(() => cache!.delete(key));
      }
    }
    pending.then(
      (text) => { if (active) setState({ key, text }); },
      (error: unknown) => {
        if (active) setState({ key, error: error instanceof Error ? error.message : translate('chat.unableToLoadFullToolCallDetails') });
      },
    );
    return () => { active = false; };
  }, [enabled, loadable, loader, key, live, item.id, attempt]);

  // A failed load is forgotten by the cache, so trying again asks once more.
  const retry = useCallback(() => { setState(null); setAttempt((value) => value + 1); }, []);
  if (inline) return { text: inline, loading: false, error: undefined, retry };
  if (!loadable) return { text: null, loading: false, error: undefined, retry };
  if (state?.key === key) return { text: state.text ?? null, loading: false, error: state.error, retry };
  return { text: null, loading: enabled, error: undefined, retry };
}

const PATH_MARKERS = ['/apps/', '/packages/', '/crates/', '/src/', '/tests/', '/docs/', '/scripts/', '/e2e/'];

/** Workspace-relative where possible, otherwise the last three path segments. */
export function displayPath(path: string, root?: string) {
  const value = path.trim().replace(/\\/g, '/');
  if (!value.startsWith('/')) return value.replace(/^\.\//, '');
  const base = root?.replace(/\\/g, '/').replace(/\/+$/, '');
  if (base && value.startsWith(`${base}/`)) return value.slice(base.length + 1);
  for (const marker of PATH_MARKERS) {
    const index = value.indexOf(marker);
    if (index >= 0) return value.slice(index + 1);
  }
  const segments = value.split('/').filter(Boolean);
  return segments.length > 3 ? `…/${segments.slice(-3).join('/')}` : value;
}

function firstLine(text: string) {
  const lines = text.replace(/\r\n/g, '\n').trim().split('\n');
  return { line: lines[0] ?? '', more: lines.length > 1 };
}

function rowTitle(item: ThreadHistoryItemDto, root?: string): { text: string; full: string; mono: boolean } {
  const full = item.text.trim();
  switch (item.kind) {
    case 'commandExecution': {
      if (item.textPruned === 'removed') return { text: translate('chat.logCommandRemoved'), full: '', mono: false };
      const command = unwrapShellCommand(item.text);
      const { line, more } = firstLine(command);
      return { text: more ? `${line} …` : line, full: command.trim(), mono: true };
    }
    case 'fileChange': {
      const paths = item.text.split(/,\s+/).filter(Boolean);
      const unique = [...new Set(paths)];
      const shown = unique.slice(0, 2).map((path) => displayPath(path, root)).join(', ');
      return { text: unique.length > 2 ? `${shown} +${unique.length - 2}` : shown, full: unique.join('\n'), mono: true };
    }
    case 'fileRead':
      return { text: displayPath(item.previewText?.trim() || item.text, root), full, mono: true };
    case 'webSearch':
      return { text: (item.previewText?.trim() || item.text).replace(/^Web search:\s*/i, ''), full, mono: false };
    case 'reasoning':
      return { text: firstLine(item.text.replace(/\*\*/g, '')).line, full, mono: false };
    default:
      return { text: firstLine(item.text).line || item.kind, full, mono: item.kind !== 'agentToolCall' };
  }
}

const MAX_INLINE_CHARS = 16_000;
const MAX_DIFF_LINES = 120;

function clip(text: string) {
  if (text.length <= MAX_INLINE_CHARS) return text;
  return `${text.slice(0, MAX_INLINE_CHARS - 4_000)}\n…\n${text.slice(-4_000)}`;
}

/** One file's sections of a patch that may cover several files. */
export function diffForPath(text: string, path: string) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const starts = lines.flatMap((line, index) => line.startsWith('--- ') && lines[index + 1]?.startsWith('+++ ') ? [index] : []);
  if (starts.length < 2) return text;
  const kept = starts.flatMap((start, index) => {
    const target = lines[start + 1]!.slice(4).replace(/^b\//, '');
    return target === path || target.endsWith(`/${path}`) || path.endsWith(`/${target}`)
      ? lines.slice(start, starts[index + 1] ?? lines.length) : [];
  });
  return kept.length ? kept.join('\n') : text;
}

/** The first lines of a diff; DiffDetail's compact mode drops the file headers. */
function inlineDiff(text: string) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  return { text: lines.slice(0, MAX_DIFF_LINES).join('\n'), hidden: Math.max(0, lines.length - MAX_DIFF_LINES) };
}

/** Codex runs every command through `bash -lc "…"`; the log shows the command itself. */
export function unwrapShellCommand(command: string) {
  const match = /^(?:\/usr)?(?:\/bin\/)?(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1\s*$/.exec(command.trim());
  if (!match) return command;
  const body = match[2]!;
  return match[1] === "'" ? body.replace(/'\\''/g, "'") : body.replace(/\\(["\\$`])/g, '$1');
}

/** A thought is text, not an operation: harnesses leave it "running" until the
    turn ends, so it never carries the running mark. */
function rowStatus(item: ThreadHistoryItemDto) {
  const status = logStatus(item.status);
  return item.kind === 'reasoning' && status === 'running' ? 'done' : status;
}

function statusTag(status: ReturnType<typeof logStatus>, review?: ThreadHistoryItemDto['autoReview']) {
  // Stopped before it ran, which is not a command that failed.
  if (review && review.status !== 'approved' && status !== 'running') return <span className="tlog-tag is-interrupted">{translate('chat.reviewNotRun')}</span>;
  if (status === 'failed') return <span className="tlog-tag is-failed">{translate('chat.logFailedTag')}</span>;
  if (status === 'interrupted') return <span className="tlog-tag is-interrupted">{translate('chat.logInterrupted')}</span>;
  if (status === 'running') return <span className="tlog-spinner" role="img" aria-label={translate('chat.logRunning')} />;
  return null;
}

/** A clipped output or diff; clicking it shows the whole text in the floating viewer. */
function Viewable({ className, label, onOpen, more, children }: {
  className: string;
  label: string;
  onOpen?: (() => void) | undefined;
  more?: string | null;
  children: ReactNode;
}) {
  if (!onOpen) return <div className={className}>{children}</div>;
  // The whole output opens from its own button, as a diagram's does; the text
  // itself stays plain to read and select.
  return (
    <div className={`${className} tlog-viewable`}>
      <button type="button" className="tlog-open-full" aria-label={label} title={label} onClick={onOpen}><Maximize2 aria-hidden="true" /></button>
      {children}
      {more ? <button type="button" className="tlog-more-lines" onClick={onOpen}>{more}</button> : null}
    </div>
  );
}

function RowDetail({ item, title, path, titleClipped = false }: { item: ThreadHistoryItemDto; title: { full: string; text: string }; path?: string; titleClipped?: boolean }) {
  // The open row shows the whole command whenever its title is cut, by the
  // log (several lines) or by the row's width: a title tooltip is not enough (§14).
  const fullCommand = item.kind === 'commandExecution' && title.full && (titleClipped || title.full !== title.text.replace(/ …$/, '')) ? title.full : null;
  const actions = useContext(TranscriptLogContext);
  const isReasoning = item.kind === 'reasoning';
  // Storage cleanup removed the output or diff: there is nothing to fetch.
  const pruned = (item.kind === 'commandExecution' || item.kind === 'fileChange') && Boolean(item.outputPrunedAt);
  const textNote = item.kind === 'commandExecution' && item.textPruned === 'truncated'
    ? <p className="tlog-empty is-pruned">{translate('chat.logCommandTruncated')}</p>
    : null;
  const detail = useItemDetail(item, !isReasoning && !pruned);
  const workspaceRoot = actions?.workspaceRoot;
  const formatPath = useCallback((path: string) => displayPath(path, workspaceRoot), [workspaceRoot]);

  if (isReasoning) {
    return <div className="tlog-detail is-prose"><GraphChatLinkifiedPlainText text={item.text} /></div>;
  }
  if (pruned) {
    const date = new Date(item.outputPrunedAt!);
    return (
      <div className="tlog-detail">
        {fullCommand ? <pre className="tlog-command">{fullCommand}</pre> : null}
        {textNote}
        <p className="tlog-empty is-pruned">{translate(item.kind === 'fileChange' ? 'chat.logDiffPruned' : 'chat.logOutputPruned', {
          date: Number.isNaN(date.getTime()) ? item.outputPrunedAt! : date.toLocaleDateString(getLocale()),
          size: formatFileSize(item.outputPrunedBytes ?? 0),
        })}</p>
      </div>
    );
  }
  if (detail.loading) return <div className="tlog-detail is-loading" role="status">{translate('chat.logLoading')}</div>;

  const text = detail.text ?? '';
  const viewTitle = item.kind === 'fileChange' ? displayPath(path ?? title.full.split('\n')[0] ?? '', workspaceRoot) : title.text.replace(/ …$/, '');
  if (item.kind === 'fileChange' && /^@@ /m.test(text)) {
    const whole = path ? diffForPath(text, path) : text;
    const diff = inlineDiff(whole);
    return (
      <div className="tlog-detail is-diff">
        <Viewable className="tlog-diff" label={translate('chat.logOpenFull')} onOpen={actions ? () => actions.openText(viewTitle, whole, 'fileChange') : undefined}
          more={diff.hidden ? translate('chat.logDiffMore', { count: diff.hidden }) : null}>
          <DiffDetail text={diff.text} compact formatPath={formatPath}
            {...(rowStatus(item) === 'done' ? { quotePath: viewTitle } : {})} />
        </Viewable>
      </div>
    );
  }

  const command = fullCommand;
  if (detail.error) {
    // Nothing loaded: a muted line in the output's place, the reason and Retry behind the mark.
    return (
      <div className="tlog-detail">
        {command ? <pre className="tlog-command">{command}</pre> : null}
        <p className="tlog-empty is-failed flex items-center gap-1">
          <span className="min-w-0">{translate('chat.unableToLoadFullToolCallDetails')}</span>
          <ErrorMark message={translate('chat.logDetailFailed', { reason: detail.error })} onRetry={detail.retry} retryLabel={translate('chat.retry')} />
        </p>
      </div>
    );
  }
  const output = text ? toolResultText(text) : '';
  const clipped = clip(output);
  const whole = item.kind === 'commandExecution' && title.full ? `$ ${title.full}\n\n${output}` : text || output;
  return (
    <div className="tlog-detail">
      {command ? <pre className="tlog-command">{command}</pre> : null}
      {textNote}
      {output ? (
        <Viewable className="tlog-output" label={translate('chat.logOpenFull')}
          onOpen={actions ? () => actions.openText(viewTitle, whole) : undefined}>
          <pre>{clipped}</pre>
        </Viewable>
      ) : command ? null : <p className="tlog-empty">{translate('chat.logNoOutput')}</p>}
    </div>
  );
}

/** Copies a command; it appears beside its row on hover, and on phones once the row is open. */
function CopyCommand({ text }: { text: string }) {
  return <CopyButton value={text} label={translate('chat.logCopyCommand')} className="tlog-copy" />;
}

export const LogRow = memo(function LogRow({ item, defaultOpen = false, path, trailing }: { item: ThreadHistoryItemDto; defaultOpen?: boolean; path?: string; trailing?: ReactNode }) {
  if (isWakeItem(item)) return <WakeRow item={item} />;
  if (item.kind === 'agentToolCall') return <SubagentRow item={item} />;
  return <OperationRow item={item} defaultOpen={defaultOpen} {...(path ? { path } : {})} {...(trailing ? { trailing } : {})} />;
});

function OperationRow({ item, defaultOpen = false, path, trailing }: { item: ThreadHistoryItemDto; defaultOpen?: boolean; path?: string; trailing?: ReactNode }) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  // An edit the turn is making shows open and folds once the turn moves on,
  // unless the reader has opened or closed it.
  const [chosen, setChosen] = usePersistedChoice('logItemChoices', `op:${item.id}`);
  const status = rowStatus(item);
  const awaiting = useAwaitingReader();
  const waits = status === 'running' && isAwaited(awaiting, item.id);
  const approvals = useItemApprovals(item.id);
  const open = chosen ?? (defaultOpen && !(awaiting.asksFirst && item.kind === 'fileChange' && status === 'running'));
  const title = rowTitle(item, actions?.workspaceRoot);
  const titleRef = useRef<HTMLSpanElement | null>(null);
  const [titleClipped, setTitleClipped] = useState(false);
  return (
    <div className="tlog-row" data-kind={item.kind} data-log-item-id={item.id} data-status={status} data-open={open || undefined}>
      <div className="tlog-row-line">
        <button type="button" className="tlog-row-head" aria-expanded={open} onClick={(event) => {
          actions?.anchor?.(event.currentTarget);
          const node = titleRef.current;
          setTitleClipped(Boolean(node && node.scrollWidth > node.clientWidth + 1));
          setChosen(!open);
        }} title={title.full}>
          <ChevronRight className="tlog-chev tlog-row-chev" aria-hidden="true" />
          <span className="tlog-glyph" aria-hidden="true">{GLYPH[item.kind] ?? '·'}</span>
          <span ref={titleRef} className={`tlog-title${title.mono ? ' is-mono' : ''}`}>{title.text}</span>
          {item.kind === 'fileChange' ? <DeltaBadges added={item.addedLines} removed={item.removedLines} /> : null}
          <AutoReviewMark review={item.autoReview} />
          {waits ? <StatusMark status="waiting" /> : statusTag(status, item.autoReview)}
        </button>
        {item.kind === 'commandExecution' && title.full ? <CopyCommand text={title.full} /> : null}
        {trailing}
      </div>
      <AutoReviewNote item={item} operation={title.full || title.text} />
      {approvals.map((record) => <AnsweredRequest key={record.id} record={record} />)}
      <Collapse open={open}><RowDetail item={item} title={title} titleClipped={titleClipped} {...(path ? { path } : {})} /></Collapse>
    </div>
  );
}

/** The time an agent has worked: its own ticking readout, so only it redraws. */
function SubagentTime({ item, info, work, running }: { item: ThreadHistoryItemDto; info: SubagentInfo | undefined; work: readonly ThreadHistoryItemDto[]; running: boolean }) {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  const now = useVisibleClock(running, 1000, element);
  const start = Date.parse(info?.startedAt ?? item.createdAt ?? '');
  const end = running ? now : Math.max(...[info?.completedAt ?? item.updatedAt, work.at(-1)?.updatedAt].map((time) => Date.parse(time ?? '')).filter(Number.isFinite));
  const time = Number.isFinite(start) && Number.isFinite(end) && end - start >= 1000 ? compactDuration(end - start) : null;
  return <span ref={setElement} className="tlog-agent-time">{time}</span>;
}

const OVER = (item: ThreadHistoryItemDto) => rowStatus(item) !== 'running';

/** One native sub-agent: who it is, what it does now (once done, what it did)
    and for how long. What it ran is inside; its name opens its own window. */
function SubagentRow({ item }: { item: ThreadHistoryItemDto }) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  const work = useSubagentWork(item.id);
  const allWork = useContext(SubagentWorkContext);
  const { info, open: openWindow } = useSubagent(item.id);
  const awaiting = useAwaitingReader();
  const [chosen, setChosen] = usePersistedChoice('logItemChoices', `op:${item.id}`);
  const [revealed, setRevealed] = usePersistedBoolean('logRunRevealed', `agent:${item.id}`, false);
  if (!info && !work.length && handlesSubagent(item)) return <OperationRow item={item} />;

  // A background agent's call ends at once while the agent works on.
  const own = rowStatus(item);
  const status = own === 'done' && info ? logStatus(info.status) : own;
  const running = status === 'running';
  const waits = running && work.some((child) => isAwaited(awaiting, child.id));
  const open = chosen ?? false;
  const title = rowTitle(item, actions?.workspaceRoot);
  // Its task names it; Codex's call has only the tool's name, the same for all.
  const name = (/^(spawn_?agent|task|agent|subagent)$/i.test(title.text) ? info?.name?.trim() : '') || title.text;
  const current = running ? work.findLast((child) => !OVER(child)) ?? work.at(-1) : undefined;
  const doing = current ? rowTitle(current, actions?.workspaceRoot) : running && info?.latestActivity ? { text: firstLine(info.latestActivity).line, mono: false } : null;
  const parts = running ? [] : activityParts(activityFromItems(withSubagentWork(work, allWork)));
  const blocks = open ? rowBlocks(work, running) : [];
  const hidden = revealed ? 0 : Math.max(0, blocks.length - INITIAL_ROWS);
  const shown = hidden ? blocks.slice(-INITIAL_ROWS) : blocks;
  return (
    <div className="tlog-row" data-kind="agentToolCall" data-agent="true" data-log-item-id={item.id} data-status={status} data-open={open || undefined}>
      <div className="tlog-row-line">
        <button type="button" className="tlog-row-head tlog-agent-head" aria-expanded={open}
          aria-label={[name, doing?.text ?? parts.map((part) => part.text).join(' · ')].filter(Boolean).join(': ')}
          onClick={(event) => { actions?.anchor?.(event.currentTarget); setChosen(!open); }}>
          <ChevronRight className="tlog-chev tlog-row-chev" aria-hidden="true" />
          <Bot className="tlog-glyph tlog-agent-icon" aria-hidden="true" />
          {openWindow ? null : <span className="tlog-agent-name" title={title.full}>{name}</span>}
        </button>
        {openWindow ? <button type="button" className="tlog-agent-name is-link" title={translate('chat.logOpenAgent', { name })} aria-label={translate('chat.logOpenAgent', { name })} onClick={openWindow}>{name}</button> : null}
        {/* The rest of the line opens the row too; the button before it says so to assistive technology. */}
        <span className={`tlog-agent-rest${doing ? '' : ' is-counts'}`} aria-hidden="true" onClick={(event) => { actions?.anchor?.(event.currentTarget); setChosen(!open); }}>
          <span className={`tlog-agent-doing${doing?.mono ? ' is-mono' : ''}`}>{doing ? doing.text : <Parts parts={parts} />}</span>
          <SubagentTime item={item} info={info} work={work} running={running} />
        </span>
        <span className="tlog-agent-mark">{waits ? <StatusMark status="waiting" /> : statusTag(status)}</span>
      </div>
      <Collapse open={open}>
        <div className="tlog-batch">
          {hidden ? <button type="button" className="tlog-more" onClick={() => setRevealed(true)}>{translate('chat.logShowAll', { count: hidden })}</button> : null}
          <LogBlocks blocks={shown} />
          {running && work.length ? null : <RowDetail item={item} title={title} />}
        </div>
      </Collapse>
    </div>
  );
}

function DeltaBadges({ added, removed }: { added?: number | null | undefined; removed?: number | null | undefined }) {
  if (!added && !removed) return null;
  return (
    <span className="tlog-delta">
      {added ? <span className="is-add">+{added}</span> : null}
      {removed ? <span className="is-remove">−{removed}</span> : null}
    </span>
  );
}

/** Three or more reads in a row are one line; opened, it lists the files. */
function ReadBatch({ items }: { items: ThreadHistoryItemDto[] }) {
  const actions = useContext(TranscriptLogContext);
  const [open, setOpen] = usePersistedBoolean(
    'logItemChoices',
    items[0]?.id ? `reads:${items[0].id}` : undefined,
    false,
  );
  return (
    <div className="tlog-row" data-kind="fileRead" data-batch="true" data-open={open || undefined}>
      <div className="tlog-row-line">
        <button type="button" className="tlog-row-head" aria-expanded={open} onClick={(event) => { actions?.anchor?.(event.currentTarget); setOpen((value) => !value); }}>
          <ChevronRight className="tlog-chev tlog-row-chev" aria-hidden="true" />
          <span className="tlog-glyph" aria-hidden="true">→</span>
          <span className="tlog-title">{translate('chat.readFileCount', { count: items.length })}</span>
          <span className="tlog-batch-names">{items.map((item) => displayPath(item.previewText?.trim() || item.text, actions?.workspaceRoot).split('/').at(-1)).join('  ')}</span>
        </button>
      </div>
      <Collapse open={open}><div className="tlog-batch">{items.map((item) => <LogRow key={item.id} item={item} />)}</div></Collapse>
    </div>
  );
}

type RowBlock =
  | { kind: 'item'; item: ThreadHistoryItemDto }
  | { kind: 'reads'; items: ThreadHistoryItemDto[] }
  | { kind: 'wakes'; items: ThreadHistoryItemDto[] };

function LogBlocks({ blocks, openDiffs }: { blocks: RowBlock[]; openDiffs?: ReadonlySet<string> }) {
  return <>{blocks.map((block) => block.kind === 'reads'
    ? <ReadBatch key={block.items[0]!.id} items={block.items} />
    : block.kind === 'wakes'
      ? <WakeBatch key={block.items[0]!.id} items={block.items} />
      : <LogRow key={block.item.id} item={block.item} defaultOpen={openDiffs?.has(block.item.id) ?? false} />)}</>;
}

/** Rows of a run. A live run never merges rows: a read or wake that finished
    would fold the rows above it into one, and the transcript would jump. */
function rowBlocks(items: readonly ThreadHistoryItemDto[], live = false): RowBlock[] {
  if (live) return items.map((item) => ({ kind: 'item', item }));
  const blocks: RowBlock[] = [];
  let index = 0;
  while (index < items.length) {
    const item = items[index]!;
    if (isWakeItem(item)) {
      let end = index;
      while (end < items.length && isWakeItem(items[end]!)) end += 1;
      if (end - index >= 2) {
        blocks.push({ kind: 'wakes', items: items.slice(index, end) });
        index = end;
        continue;
      }
    }
    if (item.kind === 'fileRead') {
      let end = index;
      while (end < items.length && items[end]!.kind === 'fileRead') end += 1;
      if (end - index >= 3) {
        blocks.push({ kind: 'reads', items: items.slice(index, end) });
        index = end;
        continue;
      }
    }
    blocks.push({ kind: 'item', item });
    index += 1;
  }
  return blocks;
}

/** Edits read as words ("edited 2 files +64 −3"); counts as icons with numbers,
    side by side after one separator. */
export function Parts({ parts }: { parts: ActivityPart[] }) {
  return (
    <>
      {parts.map((part, index) => {
        const previous = parts[index - 1];
        if (countedPart(part)) {
          return (
            <span key={part.key} className="tlog-part is-count">
              {previous && !countedPart(previous) ? <span className="tlog-sep" aria-hidden="true">·</span> : null}
              <ActivityCount part={part} />
            </span>
          );
        }
        return (
          <span key={part.key} className={`tlog-part${part.tone ? ` is-${part.tone}` : ''}`}>
            {index > 0 && !part.tone?.match(/add|remove/) ? <span className="tlog-sep" aria-hidden="true">·</span> : index > 0 ? ' ' : null}
            {part.text}
          </span>
        );
      })}
    </>
  );
}

/** Follows a label such as "Worked for 51s", so it opens with a separator. */
export function ActivitySummary({ parts }: { parts: ActivityPart[] }) {
  if (!parts.length) return null;
  return <span className="tlog-summary"><span className="tlog-sep is-lead" aria-hidden="true">·</span><Parts parts={parts} /></span>;
}

const INITIAL_ROWS = 40;
const LIVE_ROWS = 8;
const OPEN_DIFFS = 3;
const OPEN_DIFF_LINES = 40;

/** Small edits show their diff as soon as the run opens; large ones wait for a click. */
export function opensDiff(item: ThreadHistoryItemDto) {
  if (item.kind !== 'fileChange') return false;
  const lines = (item.addedLines ?? 0) + (item.removedLines ?? 0);
  return lines > 0 && lines <= OPEN_DIFF_LINES;
}

/** One run of operations between two messages. */
export const LogRun = memo(function LogRun({
  items,
  expanded,
  onToggle,
  live = false,
}: {
  items: ThreadHistoryItemDto[];
  expanded: boolean;
  onToggle: () => void;
  live?: boolean;
}) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  const work: SubagentWork = useContext(SubagentWorkContext);
  // A sub-agent's operations are inside its row and count with the run's.
  const all = useMemo(() => withSubagentWork(items, work), [items, work]);
  const counts = useMemo(() => activityFromItems(all, live), [all, live]);
  const wakes = useMemo(() => items.filter(isWakeItem).length, [items]);
  const parts = [...activityParts(counts),
    ...(wakes ? [{ key: 'wakes', count: wakes, text: translate('chat.logWakes', { count: wakes }) }] : [])];
  const running = items.some((item) => rowStatus(item) === 'running');
  const duration = itemsDuration(all);
  const blocks = useMemo(() => rowBlocks(items, live), [items, live]);
  // Only the run being worked on shows its edits; finished runs keep them folded.
  const openDiffs = useMemo(() => new Set(live ? items.filter(opensDiff).slice(0, OPEN_DIFFS).map((item) => item.id) : []), [items, live]);
  const [revealed, setRevealed] = usePersistedBoolean('logRunRevealed', items[0]?.id, false);
  const limit = live ? LIVE_ROWS : INITIAL_ROWS;
  // An agent works on while the run goes past it: its row stays in sight.
  const working = (block: RowBlock) => live && block.kind === 'item' && block.item.kind === 'agentToolCall' && rowStatus(block.item) === 'running';
  const shown = revealed || blocks.length <= limit ? blocks
    : live ? blocks.filter((block, index) => index >= blocks.length - limit || working(block)) : blocks.slice(0, limit);
  const hidden = blocks.length - shown.length;
  const more = hidden ? (
    <button type="button" className="tlog-more" onClick={() => setRevealed(true)}>{translate('chat.logShowAll', { count: hidden })}</button>
  ) : null;

  return (
    <section className="tlog-run" data-open={expanded || undefined} data-running={running || undefined} data-failed={counts.failed > 0 || undefined}>
      <button type="button" className="tlog-run-head" aria-expanded={expanded} onClick={(event) => { actions?.anchor?.(event.currentTarget); onToggle(); }}>
        <ChevronRight className="tlog-chev" aria-hidden="true" />
        <span className="tlog-summary">
          {parts.length ? <Parts parts={parts} /> : translate('chat.operationCount', { count: items.length })}
          {duration && !running ? <span className="tlog-part is-time"><span className="tlog-sep" aria-hidden="true">·</span>{compactDuration(duration)}</span> : null}
        </span>
        {/* A live run's running rows carry the mark themselves, open or folded. */}
        {running && !live ? <span className="tlog-spinner" role="img" aria-label={translate('chat.logRunning')} /> : null}
        <span className="tlog-rule" aria-hidden="true" />
      </button>
      {/* Folded by the reader while it works: what is still running stays in sight. */}
      {!expanded && running ? <div className="tlog-run-live">
        {items.filter((item) => rowStatus(item) === 'running').map((item) => <LogRow key={item.id} item={item} />)}
      </div> : null}
      <Collapse open={expanded}>
        <div className="tlog-run-body">
          {live ? more : null}
          <LogBlocks blocks={shown} openDiffs={openDiffs} />
          {live ? null : more}
        </div>
      </Collapse>
    </section>
  );
});

function OpenChange({ name, onOpen }: { name: string; onOpen: () => void }) {
  const label = translate('chat.logOpenChange');
  return <button type="button" className="tlog-open-change" title={label} aria-label={`${label}: ${name}`} onClick={onOpen}><GitBranch aria-hidden="true" /></button>;
}

/** The files a turn changed, opened from its work line without opening the work:
    one row each, the first few small edits showing their diff. */
export function ChangedFiles({
  files,
  total,
}: {
  files: ThreadTurnChangedFileDto[];
  total?: number;
}) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  const link = actions?.fileChanges;
  const changes = useFileChanges(link?.source ?? null);
  if (!files.length) return null;
  // Only a file that is still uncommitted has something to show in the Git panel.
  const change = (path: string) => {
    if (!changes) return null;
    const absolute = changePath(path, actions?.workspaceRoot ?? changes.root);
    return changes.files.has(absolute) ? absolute : null;
  };
  const small = new Set(files.filter((file) => opensDiff({ id: file.itemId, kind: 'fileChange', text: file.path, addedLines: file.addedLines ?? null, removedLines: file.removedLines ?? null }))
    .slice(0, OPEN_DIFFS).map((file) => file.path));
  const more = Math.max(0, (total ?? 0) - files.length);
  return (
    <div className="tlog-files">
      {files.map((file) => (
        <LogRow key={file.path} path={file.path} defaultOpen={small.has(file.path)} trailing={change(file.path)
          ? <OpenChange name={displayPath(file.path, actions?.workspaceRoot)} onOpen={() => { const path = change(file.path); if (path) link?.open(path); }} /> : undefined} item={{
          id: file.itemId, kind: 'fileChange', text: file.path, status: 'completed', hasDeferredDetail: true,
          addedLines: file.addedLines ?? null, removedLines: file.removedLines ?? null,
        }} />
      ))}
      {more ? <p className="tlog-files-more">{translate('chat.logMoreFiles', { count: more })}</p> : null}
    </div>
  );
}

/** A run of a folded turn whose operations are not loaded yet: its summary line
    only. Opening it loads the turn and opens the matching run in place. Without
    `onOpen` it is a plain summary line (a read-only share has nothing behind it). */
export function RunPlaceholder({ segment, loading = false, onOpen, open = false, note, countsShown = false }: {
  segment: ThreadTurnActivitySegmentDto;
  loading?: boolean;
  onOpen?: () => void;
  /** Its work is shown under it (a folded turn's stretch opened in place). */
  open?: boolean;
  /** One more part before the time, such as "6 notes" in a read-only share. */
  note?: ReactNode;
  /** The turn's line above gives the same counts: show only the note and time. */
  countsShown?: boolean;
}) {
  useI18n();
  const actions = useContext(TranscriptLogContext);
  const parts = countsShown ? [] : activityParts(segmentCounts(segment));
  const duration = segmentDuration(segment);
  const summary = <>
    {onOpen ? <ChevronRight className="tlog-chev" aria-hidden="true" /> : null}
    <span className="tlog-summary">
      {parts.length ? <Parts parts={parts} /> : note ? null : translate('chat.logActivity')}
      {note ? <span className="tlog-part is-note">{parts.length ? <span className="tlog-sep" aria-hidden="true">·</span> : null}{note}</span> : null}
      {duration ? <span className="tlog-part is-time"><span className="tlog-sep" aria-hidden="true">·</span>{compactDuration(duration)}</span> : null}
    </span>
    {loading ? <span className="tlog-spinner" role="img" aria-label={translate('chat.logLoading')} /> : null}
    <span className="tlog-rule" aria-hidden="true" />
  </>;
  return (
    <section className="tlog-run" data-placeholder="true" data-open={open || undefined}>
      {onOpen
        ? <button type="button" className="tlog-run-head" aria-expanded={open} aria-busy={loading} disabled={loading} onClick={(event) => { actions?.anchor?.(event.currentTarget); onOpen(); }}>{summary}</button>
        : <div className="tlog-run-head">{summary}</div>}
    </section>
  );
}
