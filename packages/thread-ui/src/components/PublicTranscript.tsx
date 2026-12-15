import { HarnessSwitchDivider } from './timeline/HarnessSwitchDivider';
import { getLocale } from '../i18n';
import { translate, useI18n } from '../i18n';
import { ChevronRight } from 'lucide-react';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ThreadHistoryItemDto, ThreadTurnActivitySegmentDto, ThreadTurnDto } from '@pockymoe/shared';
import { GraphChatMessageFrame } from './graph-chat/GraphChatMessageFrame';
import { GraphChatMessageContent, TranscriptImages } from './graph-chat/GraphChatMessageContent';
import { GraphChatAgentMessageBody, GraphChatUserMessageBody, MessagePreviewContext } from './graph-chat/GraphChatMessageBody';
import { MessageExpansionScope } from './graph-chat/MessageExpansionScope';
import { TurnUsageInline } from './timeline/TurnUsageInline';
import { formatWorkedDuration } from './timeline/TimelineTurnRows';
import { formatMessageTimestamp } from './threadPresentation';
import { isSubstantiveAnswer } from './timeline/answerSections';
import { activityParts, sameCounts, segmentCounts, stretchFromItems, type ActivityCounts } from './timeline/activity';
import { ActivitySummary, RunPlaceholder } from './timeline/TranscriptLog';
import { ComposerJumpLatestButton } from './composer/ComposerJumpLatestButton';
import { findTurnTarget, isNearBottom } from './timeline/timelineScroll';

/** Counts and times of the operations before a message: never a command, input,
 *  output, path or query (docs/account-key-trust.md#public-links). */
export interface PublicTranscriptWork {
  commands?: number;
  fileChanges?: number;
  changedFiles?: number;
  addedLines?: number;
  removedLines?: number;
  reads?: number;
  searches?: number;
  tools?: number;
  agents?: number;
  failed?: number;
  startedAt?: string;
  endedAt?: string;
}
export interface PublicTranscriptMessage {
  role: 'user' | 'assistant';
  text: string;
  createdAt?: string | null;
  /** `prose` snapshots: a reply the app keeps in view (substantive, or the turn's last). */
  answer?: boolean;
  /** `prose` snapshots: what ran between the previous message and this one. */
  work?: PublicTranscriptWork;
}
export interface PublicTranscriptTurn {
  id?: string;
  messages: PublicTranscriptMessage[];
  /** `prose` snapshots: what ran after the last message. */
  workAfter?: PublicTranscriptWork;
  startedAt?: string | null;
  completedAt?: string | null;
  model?: ThreadTurnDto['model'];
  reasoningEffort?: ThreadTurnDto['reasoningEffort'];
  tokenUsage?: ThreadTurnDto['tokenUsage'];
  priceEstimate?: ThreadTurnDto['priceEstimate'];
}
export interface PublicTranscriptSnapshot {
  harnessSwitches?: import('@pockymoe/shared').ThreadHistoryItemDto[];
  title: string;
  createdAt: string;
  turnCount: number;
  turns: PublicTranscriptTurn[];
  theme?: 'light' | 'dark';
  images?: Record<string, string>;
  imageAliases?: Record<string, string>;
  live?: boolean;
  stale?: boolean;
  updatedAt?: string;
  /** `prose`: every agent message with work as counts. Absent: prompts and each
   *  turn's last reply only (links and exports from before, HTML exports). */
  projection?: 'prose';
}

const WORK_KEYS = ['commands', 'fileChanges', 'changedFiles', 'addedLines', 'removedLines', 'reads', 'searches', 'tools', 'agents', 'failed'] as const;

/** The counts of a stretch of operations, without reasoning (it is not published). */
function publicWork(items: ThreadHistoryItemDto[]): PublicTranscriptWork | undefined {
  const stretch = stretchFromItems(items, null);
  if (!stretch) return undefined;
  const work: PublicTranscriptWork = {};
  for (const key of WORK_KEYS) if (stretch[key]) work[key] = stretch[key];
  if (!Object.keys(work).length) return undefined;
  if (stretch.startedAt) work.startedAt = stretch.startedAt;
  if (stretch.endedAt) work.endedAt = stretch.endedAt;
  return work;
}

/** Same projection as the Supervisor's `project_prose_turn` (runtime publications.rs). */
function proseTurn(turn: ThreadTurnDto): Pick<PublicTranscriptTurn, 'messages' | 'workAfter'> {
  const published = (item: ThreadHistoryItemDto) => item.kind === 'userMessage' || (item.kind === 'agentMessage' && Boolean(item.text.trim()));
  const finalId = turn.status === 'inProgress' ? undefined : turn.items.findLast(item => item.kind === 'agentMessage' && published(item))?.id;
  const messages: PublicTranscriptMessage[] = [];
  let pending: ThreadHistoryItemDto[] = [];
  for (const item of turn.items) {
    if (!published(item)) { pending.push(item); continue; }
    const work = publicWork(pending);
    pending = [];
    const assistant = item.kind === 'agentMessage';
    messages.push({
      role: assistant ? 'assistant' : 'user', text: item.text, createdAt: item.createdAt ?? null,
      ...(assistant && (item.id === finalId || isSubstantiveAnswer(item)) ? { answer: true } : {}),
      ...(work ? { work } : {}),
    });
  }
  const workAfter = publicWork(pending);
  return { messages, ...(workAfter ? { workAfter } : {}) };
}

/** What a share publishes. `prose` is for public links; without it (HTML exports)
 *  each turn keeps its prompts and last reply only. */
export function transcriptSnapshot(title: string, turns: ThreadTurnDto[], theme: 'light' | 'dark', { prose = false }: { prose?: boolean } = {}): PublicTranscriptSnapshot {
  return {
    title, createdAt: new Date().toISOString(), turnCount: turns.length, theme,
    ...(prose ? { projection: 'prose' as const } : {}),
    turns: turns.map(turn => {
      const meta = {
        id: turn.id, startedAt: turn.startedAt ?? null, completedAt: turn.completedAt ?? null,
        model: turn.model ?? null, reasoningEffort: turn.reasoningEffort ?? null,
        tokenUsage: turn.tokenUsage ?? null, priceEstimate: turn.priceEstimate ?? null,
      };
      if (prose) return { ...meta, ...proseTurn(turn) };
      const final = turn.status === 'inProgress' ? undefined : turn.items.findLast(item => item.kind === 'agentMessage' && !('phase' in item && item.phase === 'commentary'));
      return {
        ...meta,
        messages: turn.items.filter(item => item.kind === 'userMessage' || item === final).map(item => ({
          role: item.kind === 'userMessage' ? 'user' as const : 'assistant' as const, text: item.text, createdAt: item.createdAt ?? null,
        })),
      };
    }),
  };
}

function segmentOf(works: (PublicTranscriptWork | undefined)[]): ThreadTurnActivitySegmentDto | null {
  const present = works.filter((work): work is PublicTranscriptWork => Boolean(work));
  if (!present.length) return null;
  const segment = { before: null } as ThreadTurnActivitySegmentDto;
  for (const key of WORK_KEYS) {
    const total = present.reduce((sum, work) => sum + (work[key] ?? 0), 0);
    if (total) segment[key] = total;
  }
  const startedAt = present.find(work => work.startedAt)?.startedAt;
  const endedAt = present.findLast(work => work.endedAt)?.endedAt;
  if (startedAt) segment.startedAt = startedAt;
  if (endedAt) segment.endedAt = endedAt;
  return segment;
}

// Same as the app's folded turn (TimelineTurnRows): past three answers, all but
// the last two fold behind "N earlier answers"; narration previews at 240.
const EARLIER_ANSWERS_AFTER = 3;
const KEPT_ANSWERS = 2;
const NARRATION_PREVIEW_CHARS = 240;

type Block =
  | { kind: 'shown'; index: number; message: PublicTranscriptMessage }
  | { kind: 'stretch'; key: string; notes: { index: number; message: PublicTranscriptMessage }[]; tail?: PublicTranscriptWork };

/** Prompts and answers stay in view; the narration and work between them are one
 *  line per stretch, which opens to the narration with its work between. */
function proseBlocks(messages: PublicTranscriptMessage[], from: number, workAfter: PublicTranscriptWork | undefined): Block[] {
  const blocks: Block[] = [];
  let stretch: Extract<Block, { kind: 'stretch' }> | null = null;
  const open = (index: number) => (stretch ??= { kind: 'stretch', key: `s${index}`, notes: [] });
  messages.forEach((message, index) => {
    if (index < from) return;
    if (message.role === 'user' || message.answer) {
      // The work right before a prompt or an answer closes the stretch before it.
      if (message.work) open(index).tail = message.work;
      if (stretch) blocks.push(stretch);
      stretch = null;
      blocks.push({ kind: 'shown', index, message });
    } else open(index).notes.push({ index, message });
  });
  if (workAfter) open(messages.length).tail = workAfter;
  if (stretch) blocks.push(stretch);
  return blocks;
}

type StretchBlock = Extract<Block, { kind: 'stretch' }>;
type RenderMessage = (message: PublicTranscriptMessage, index: number) => ReactNode;

/** A stretch opened: its narration with the work before each note as a line. */
function StretchBody({ block, render }: { block: StretchBlock; render: RenderMessage }) {
  const line = (work: PublicTranscriptWork | undefined) => {
    const part = segmentOf([work]);
    return part ? <RunPlaceholder segment={part} /> : null;
  };
  return <div className="thread-stretch-work tlog-run-body">
    {block.notes.map(({ index, message }) => <Fragment key={index}>{line(message.work)}{render(message, index)}</Fragment>)}
    {line(block.tail)}
  </div>;
}

function Stretch({ block, render, total }: { block: StretchBlock; render: RenderMessage; total: ActivityCounts | null }) {
  useI18n();
  const [open, setOpen] = useState(false);
  const segment = segmentOf([...block.notes.map(note => note.message.work), block.tail]);
  // Like the app's folded turn: a stretch holding all of the turn's work leaves
  // the counts to the turn's line.
  const countsShown = Boolean(segment && total && sameCounts(segmentCounts(segment), total));
  if (!block.notes.length) return segment ? <RunPlaceholder segment={segment} countsShown={countsShown} /> : null;
  return <div className="thread-execution-timeline">
    <RunPlaceholder segment={segment ?? { before: null }} open={open} onOpen={() => setOpen(value => !value)} countsShown={countsShown}
      note={translate('sharing.notes', { count: block.notes.length })} />
    {open ? <StretchBody block={block} render={render} /> : null}
  </div>;
}

function ProseTurn({ turn, turnKey, render, worked }: {
  turn: PublicTranscriptTurn;
  turnKey: string;
  render: RenderMessage;
  worked: (parts: ReactNode, toggle?: { open: boolean; onToggle: () => void }) => ReactNode;
}) {
  useI18n();
  const [earlierOpen, setEarlierOpen] = useState(false);
  // A working turn shows its work, a finished one folds it, as in the app.
  const [headOpen, setHeadOpen] = useState(!turn.completedAt);
  const { messages } = turn;
  const lead = messages.findIndex(message => message.role !== 'user');
  const leading = lead < 0 ? messages : messages.slice(0, lead);
  const all = lead < 0 ? [] : proseBlocks(messages, lead, turn.workAfter);
  // The work before the first answer is the turn's line, as in the app's folded
  // turn: its counts are the line's, and its notes open from the line.
  const head = all[0]?.kind === 'stretch' ? all[0] : null;
  const blocks = head ? all.slice(1) : all;
  const lastAssistant = messages.findLastIndex(message => message.role === 'assistant');
  const answerBlocks = blocks.flatMap((block, at) => block.kind === 'shown' && block.message.answer && block.index !== lastAssistant ? [at] : []);
  const cut = answerBlocks.length > EARLIER_ANSWERS_AFTER ? answerBlocks[answerBlocks.length - KEPT_ANSWERS]! : 0;
  const earlier = blocks.slice(0, cut);
  // A prompt sent while the agent worked never folds away, nor the work after it.
  const lastPrompt = earlier.findLastIndex(block => block.kind === 'shown' && block.message.role === 'user');
  const shown = cut > 0 && !earlierOpen ? [
    ...earlier.filter(block => block.kind === 'shown' && block.message.role === 'user'),
    ...(lastPrompt >= 0 ? earlier.slice(lastPrompt + 1).filter(block => block.kind === 'stretch') : []),
    ...blocks.slice(cut),
  ] : blocks;
  // The answers a reader came for (the last two and the last reply) never fold;
  // narration previews; other answers fold like the app's.
  const preview = useMemo(() => {
    const answers = messages.flatMap((message, index) => message.answer && index !== lastAssistant ? [index] : []);
    const kept = new Set([...answers.slice(-KEPT_ANSWERS), lastAssistant].map(index => `${turnKey}:${index}`));
    const narration = new Set(messages.flatMap((message, index) => message.role === 'assistant' && !message.answer ? [`${turnKey}:${index}`] : []));
    return (id: string | undefined) => !id ? undefined : kept.has(id) ? Number.MAX_SAFE_INTEGER : narration.has(id) ? NARRATION_PREVIEW_CHARS : undefined;
  }, [messages, lastAssistant, turnKey]);
  const totalSegment = segmentOf([...messages.map(message => message.work), turn.workAfter]);
  const total = totalSegment ? segmentCounts(totalSegment) : null;
  const parts = total ? activityParts(total) : [];
  const headNotes = Boolean(head?.notes.length);
  return <MessagePreviewContext.Provider value={preview}>
    {leading.map((message, index) => render(message, index))}
    {worked(<ActivitySummary parts={parts} />, headNotes ? { open: headOpen, onToggle: () => setHeadOpen(value => !value) } : undefined)}
    {head && headNotes && headOpen ? <div className="thread-execution-timeline"><StretchBody block={head} render={render} /></div> : null}
    <div className="thread-answer-sequence">
      {cut > 0 ? <button type="button" className="thread-earlier-answers" aria-expanded={earlierOpen} onClick={() => setEarlierOpen(value => !value)}>
        <ChevronRight className="tlog-chev" aria-hidden="true" />
        <span>{translate('chat.earlierAnswers', { count: earlier.filter(block => block.kind === 'shown' && block.message.answer).length })}</span>
        <span className="tlog-rule" aria-hidden="true" />
      </button> : null}
      {shown.map(block => block.kind === 'shown'
        ? <div className="thread-answer-section" key={`m${block.index}`}>{render(block.message, block.index)}</div>
        : <Stretch key={block.key} block={block} render={render} total={total} />)}
    </div>
  </MessagePreviewContext.Provider>;
}

/**
 * The thread's turn navigation (ComposerJumpLatestButton) for a page that scrolls
 * the window: previous/next turn by the same rule as the thread, and "Latest",
 * which keeps following new content while the reader stays at the end.
 */
function PublicTranscriptNavigation({ contentKey }: { contentKey: unknown }) {
  const target = useRef<string | null>(null);
  /** At the end, or on the way there after Latest: new content keeps it there. */
  const following = useRef(false);
  const seeking = useRef(false);
  const [state, setState] = useState({ atEnd: true, previous: false, next: false });
  const turns = () => Array.from(document.querySelectorAll<HTMLElement>('.public-transcript [data-timeline-turn]'));
  const atEnd = () => isNearBottom({ scrollHeight: document.documentElement.scrollHeight, scrollTop: window.scrollY, clientHeight: window.innerHeight });
  const toEnd = (behavior: ScrollBehavior) => window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
  const update = useCallback(() => {
    const elements = turns();
    const end = atEnd();
    if (end) seeking.current = false;
    following.current = end || seeking.current;
    setState({ atEnd: following.current, previous: Boolean(findTurnTarget(elements, target.current, 8, -1)), next: Boolean(findTurnTarget(elements, target.current, 8, 1)) });
  }, []);
  useEffect(() => {
    update();
    // The reader taking over ends a Latest jump that is still on its way.
    const takeOver = () => { seeking.current = false; };
    const content = document.querySelector('.public-transcript-content');
    // Messages render their Markdown as they come into view, so the page grows
    // while it scrolls: a reader following the end stays there.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (following.current) toEnd('auto'); });
    if (content) resize?.observe(content);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(type, takeOver, { passive: true });
    return () => {
      resize?.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(type, takeOver);
    };
  }, [update]);
  // New content on a live link: a reader at the end stays at the end.
  useLayoutEffect(() => {
    if (following.current) toEnd('auto');
    update();
  }, [contentKey, update]);
  const jump = (direction: -1 | 1) => {
    const element = findTurnTarget(turns(), target.current, 8, direction);
    if (!element) return;
    seeking.current = false;
    target.current = element.dataset.turnId ?? null;
    window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 8, behavior: 'smooth' });
    update();
  };
  return <div className="public-transcript-navigation">
    <div className="public-transcript-navigation-anchor">
      <ComposerJumpLatestButton activeView="chat" followTail={state.atEnd}
        onToggleFollow={() => {
          target.current = null; seeking.current = true; following.current = true;
          // Hide Latest first: hiding the focused button makes React restore the
          // page's scroll position in that commit, which would cancel the scroll.
          setState(current => ({ ...current, atEnd: true }));
          requestAnimationFrame(() => toEnd('smooth'));
        }}
        canJumpToPreviousTurn={state.previous} onJumpToPreviousTurn={() => jump(-1)}
        canJumpToNextTurn={state.next} onJumpToNextTurn={() => jump(1)} />
    </div>
  </div>;
}

// The same message frame, Markdown/code renderer and usage row as the live
// thread. No timeline adapter, command history or composer is mounted; the
// page that shows a link adds the thread's turn navigation (`navigation`).
export function PublicTranscript({snapshot, navigation = false}: {snapshot: PublicTranscriptSnapshot; navigation?: boolean}) {
  useI18n();
  const scrollRoot = useRef<HTMLDivElement | null>(null);
  const prose = snapshot.projection === 'prose';
  const message = (item: PublicTranscriptMessage, index: number, id?: string) => <GraphChatMessageFrame
    key={index} kind={item.role === 'user' ? 'userMessage' : 'agentMessage'}
    timeLabel={item.createdAt ? formatMessageTimestamp(item.createdAt) : undefined}
  >
    {item.role === 'user' ? <GraphChatUserMessageBody text={item.text} attachmentPreviewUrls={snapshot.images} />
      : prose ? <div className="thread-graph-message-prose"><GraphChatAgentMessageBody messageId={id} text={item.text} scrollRootRef={scrollRoot} /></div>
      : <div className="thread-graph-message-prose"><GraphChatMessageContent readOnly content={item.text} /></div>}
  </GraphChatMessageFrame>;
  return <TranscriptImages.Provider value={snapshot}><main className="public-transcript thread-ui-shell" data-theme-effective={snapshot.theme ?? 'dark'}>
    <div className="public-transcript-content">
      <header className="public-transcript-header"><h1>{snapshot.title}</h1><p>{snapshot.live ? translate("sharing.liveReadOnlyThread") : translate("sharing.readOnlySnapshot")} · {snapshot.turnCount} {translate("sharing.turns_7cb1b2")}{snapshot.live && snapshot.updatedAt ? translate("sharing.updated", { value1: new Date(snapshot.updatedAt).toLocaleString(getLocale()) }) : ''}</p>{snapshot.stale && <p role="status">{translate("sharing.theDeviceIsUnavailableShowingTheLast")}</p>}</header>
      {snapshot.harnessSwitches?.filter(entry => !entry.afterTurnId).map(entry => <HarnessSwitchDivider key={entry.id} entry={entry} turn={{id:entry.id,items:[],status:'completed',startedAt:null,error:null}} />)}
      {snapshot.turns.map((turn, index) => {
        const displayTurn: ThreadTurnDto = {id:`snapshot-${index}`,status:'completed',error:null,items:[],startedAt:turn.startedAt ?? null,completedAt:turn.completedAt ?? null,model:turn.model ?? null,reasoningEffort:turn.reasoningEffort ?? null,tokenUsage:turn.tokenUsage ?? null,priceEstimate:turn.priceEstimate ?? null};
        // The line opens only what a reader can see (a prose turn's notes before
        // its first answer); otherwise it is text, without a chevron.
        const worked = (activity?: ReactNode, toggle?: { open: boolean; onToggle: () => void }) => {
          const label = <><span className="thread-graph-worked-label shrink-0">{formatWorkedDuration(turn.startedAt, turn.completedAt, [])}</span>{activity}</>;
          return <div className="thread-graph-worked-summary flex w-full items-center gap-2 py-2 text-sm" aria-label={translate("sharing.turnSummary")}>
            {toggle ? <button type="button" className="thread-worked-toggle group flex min-w-0 items-center gap-2 text-left transition" aria-expanded={toggle.open} onClick={toggle.onToggle}>
              <ChevronRight className={`thread-worked-chevron h-4 w-4 shrink-0 transition ${toggle.open ? 'rotate-90' : ''}`} aria-hidden="true" />
              {label}
            </button> : label}
            {turn.model || turn.tokenUsage ? <TurnUsageInline turn={displayTurn} readOnly /> : null}
            <span className="thread-graph-worked-rule h-px min-w-0 flex-1" aria-hidden="true" />
          </div>;
        };
        const key = `turn-${index}`;
        return <section key={index} className="thread-graph-turn public-transcript-turn" data-timeline-turn="" data-turn-id={key}>
          {prose ? <MessageExpansionScope turnId={key}>
            <ProseTurn turn={turn} turnKey={key} worked={worked} render={(item, at) => message(item, at, `${key}:${at}`)} />
          </MessageExpansionScope> : <>
            {turn.messages.filter(item => item.role === 'user').map((item, at) => message(item, at))}
            {worked()}
            {turn.messages.filter(item => item.role === 'assistant').map((item, at) => message(item, at))}
          </>}
          {snapshot.harnessSwitches?.filter(entry => entry.afterTurnId === turn.id).map(entry => <HarnessSwitchDivider key={entry.id} entry={entry} turn={displayTurn} />)}
        </section>;
      })}
    </div>
    {navigation ? <PublicTranscriptNavigation contentKey={snapshot.updatedAt ?? snapshot.turns} /> : null}
  </main></TranscriptImages.Provider>;
}
