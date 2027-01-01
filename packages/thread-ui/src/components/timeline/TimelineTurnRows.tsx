import { useAwaitingReader } from '../requests/awaitingReader';
import { handlesSubagent, splitSubagentWork, SubagentWorkContext } from './subagents';
import { AnsweredRequest } from '../requests/AnsweredRequest';
import { AnsweredRequestsContext, answerItems, isOperationApproval, withAnsweredRequests } from '../requests/answeredRequests';
import { translate, useI18n } from '../../i18n';
import { formatDurationSeconds } from './durationFormatting';
import {
  Component,
  createRef,
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  type RefCallback,
  type ContextType,
  type ReactNode,
  type RefObject,
  useContext,
} from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';

import type { ThreadHistoryItemDto, ThreadTurnActivitySegmentDto } from '@pockymoe/shared';

import type { ThreadTimelineAdapter } from '../../adapters';
import {
  formatLongTimestamp,
  formatMessageTimestamp,
  formatPreciseMessageTimestamp,
  formatShortTimestamp,
} from '../threadPresentation';
import {
  GraphChatAgentToolCallItem as AgentToolCallItem,
  GraphChatArtifactHistoryItem as ArtifactHistoryItem,
  GraphChatCommandItem as CommandItem,
  GraphChatContextCompactionItem as ContextCompactionItem,
  GraphChatFileChangeItem as FileChangeItem,
  GraphChatFileReadItem as FileReadItem,
  GraphChatGenericHistoryItem as GenericHistoryItem,
  GraphChatHookItem as HookItem,
  GraphChatImageItem as ImageItem,
  GraphChatPlanHistoryItem as PlanHistoryItem,
  GraphChatSkillToolCallItem as SkillToolCallItem,
  GraphChatToolCallItem as ToolCallItem,
  GraphChatWebSearchItem as WebSearchItem,
} from '../graph-chat/GraphChatHistoryItems';
import { GraphChatCompactMessageItem as CompactMessageItem } from '../graph-chat/GraphChatCompactMessageItem';
import { MessageExpansionScope } from '../graph-chat/MessageExpansionScope';
import { GraphChatTurnBody } from '../graph-chat/GraphChatTurnBody';
import { GraphChatTurnFrame } from '../graph-chat/GraphChatTurnFrame';
import { echoesFailure, TurnPromptContext } from '../graph-chat/turnPrompts';
import { TurnHead } from './TurnHead';
import { TranscriptAgentByline } from '../graph-chat/TranscriptAgent';
import {
  countTurnSteps,
  getLiveOutputTailForTurn,
  groupTimelineHistoryItems,
  isActiveTurnStatus,
  isCompactChatItem,
  isRunningHistoryStatus,
  mergeLiveTurnItems,
  parseHookPromptText,
  prepareTurnItemsForRendering,
  type TimelineHistoryEntry,
  type TimelineTurn,
} from './timelineItems';
import { groupAnswerSections, isSubstantiveAnswer } from './answerSections';
import { TurnTokenSummary } from './tokenFormatting';
import { TurnStatusBar } from './turnStatus';
import { Collapse } from './Collapse';
import { ErrorMark } from '../copy/ErrorMark';
import { isWakeEnvelope } from './peerWork';
import { describeTurnError } from './turnErrors';
import { TurnFailureNote } from './TurnFailureNote';
import { activityParts, hasActivity, logStatus, resolveTurnFileSummary, sameCounts, segmentCounts, storySegments, stretchBetween, stretchFromItems, turnActivity, turnChangedFiles } from './activity';
import { MessagePreviewContext } from '../graph-chat/GraphChatMessageBody';
import { ScrollAnchorContext } from './scrollAnchor';
import { ActivitySummary, ChangedFiles, isLogItem, LogRow, LogRun, opensDiff, Parts, RunPlaceholder, TranscriptLogContext } from './TranscriptLog';
import { useAppShellNav } from '../../app-shell/AppShellNavContext';
import { updateThreadReadingState } from './readingState';
import {
  readTurnReadingState,
  usePersistedBoolean,
  useThreadReadingStateKey,
} from './readingStateContext';

const NO_ITEMS: ThreadHistoryItemDto[] = [];
const NO_ANSWERS: NonNullable<TimelineTurn['answeredRequests']> = [];
const FILE_PARTS = new Set(['edits', 'added', 'removed']);
/** A finished turn's narration before its answer opens on about this much. */
const NARRATION_PREVIEW_CHARS = 240;
/** Past this many answers a finished turn folds all but its last KEPT_ANSWERS. */
const EARLIER_ANSWERS_AFTER = 3;
const KEPT_ANSWERS = 2;

type LivePlan = {
  turnId: string;
  explanation: string | null;
  plan: Array<{ step: string; status: string }>;
  updatedAt?: string | null;
};

type SelectArtifactHandler = (input: {
  item: ThreadHistoryItemDto & { kind: 'artifact' };
  artifact: NonNullable<ThreadHistoryItemDto['artifact']>;
}) => void;

type OpenExpandedTextHandler = (title: string, text: string) => void;

type OpenCommandDetailHandler = (
  item: ThreadHistoryItemDto & { kind: 'commandExecution' },
  title: string,
) => void;

type OpenToolCallDetailHandler = (
  item: ThreadHistoryItemDto & {
    kind: 'toolCall' | 'agentToolCall' | 'skillToolCall';
  },
  title: string,
) => void;

type OpenDeferredHistoryItemDetailHandler = (
  item: ThreadHistoryItemDto,
  title: string,
  fallbackText: string,
  loadingText: string,
  errorText: string,
) => void;

function timestampForHistoryItem(
  item: ThreadHistoryItemDto,
  fallback: string | null,
) {
  return item.createdAt ?? fallback;
}

interface HistoryItemRowProps {
  threadId: string | undefined;
  item: ThreadHistoryItemDto;
  scrollRootRef: RefObject<HTMLDivElement | null>;
  timeLabel?: ReactNode;
  timeTitle?: string | null | undefined;
  timeMeta?: ReactNode;
  autoOpenToolDetails?: boolean;
  onOpenExpandedText: OpenExpandedTextHandler;
  onOpenCommandDetail: OpenCommandDetailHandler;
  onOpenToolCallDetail: OpenToolCallDetailHandler;
  onOpenDeferredHistoryItemDetail: OpenDeferredHistoryItemDetailHandler;
  onSelectArtifact?: SelectArtifactHandler;
  onBeforeMessageResize?: (anchor?: Element | null) => void;
  adapter?: ThreadTimelineAdapter | undefined;
}

export const HistoryItemRow = memo(function HistoryItemRow({
  threadId,
  item,
  scrollRootRef,
  onOpenExpandedText,
  onOpenCommandDetail,
  onOpenToolCallDetail,
  onOpenDeferredHistoryItemDetail,
  onSelectArtifact,
  onBeforeMessageResize,
  adapter,
  timeLabel,
  timeTitle,
  timeMeta,
  autoOpenToolDetails = false,
}: HistoryItemRowProps) {
  const { locale: i18nLocale } = useI18n();
  const shellNav = useAppShellNav();
  if (item.kind === 'reasoning' && !shellNav?.showReasoningSummaries) return null;
  if (item.answeredRequest) return <AnsweredRequest record={item.answeredRequest} alone />;
  if (isCompactChatItem(item.kind)) {
    return (
      <CompactMessageItem
        threadId={threadId}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'userMessage' | 'agentMessage';
          }
        }
        scrollRootRef={scrollRootRef}
        timeLabel={timeLabel}
        timeTitle={timeTitle}
        {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
        {...(adapter ? { adapter } : {})}
      />
    );
  }

  if (item.kind === 'reasoning') {
    return (
      <CompactMessageItem
        item={{
          ...item,
          kind: 'agentMessage',
          status: item.status ?? null,
        }}
        variant="reasoning"
        scrollRootRef={scrollRootRef}
        timeLabel={timeLabel}
        timeTitle={timeTitle}
        {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
      />
    );
  }

  if (item.kind === 'artifact') {
    return (
      <ArtifactHistoryItem
        item={
          item as ThreadHistoryItemDto & {
            kind: 'artifact';
          }
        }
        timeMeta={timeMeta}
        {...(onSelectArtifact
          ? {
              onSelect: (nextItem, artifact) =>
                onSelectArtifact({ item: nextItem, artifact }),
            }
          : {})}
      />
    );
  }

  if (item.kind === 'commandExecution') {
    return (
      <CommandItem
        autoOpen={autoOpenToolDetails}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'commandExecution';
          }
        }
        onOpen={onOpenCommandDetail}
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'toolCall') {
    return (
      <ToolCallItem
        autoOpen={autoOpenToolDetails}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'toolCall';
          }
        }
        onOpen={onOpenToolCallDetail}
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'agentToolCall') {
    return (
      <AgentToolCallItem
        autoOpen={autoOpenToolDetails}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'agentToolCall';
          }
        }
        onOpen={onOpenToolCallDetail}
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'skillToolCall') {
    return (
      <SkillToolCallItem
        autoOpen={autoOpenToolDetails}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'skillToolCall';
          }
        }
        onOpen={onOpenToolCallDetail}
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'webSearch') {
    const typedItem = item as ThreadHistoryItemDto & {
      kind: 'webSearch';
    };
    const detailText =
      typedItem.detailText?.trim() || typedItem.text || translate("chat.webSearch");
    return (
      <WebSearchItem
        autoOpen={autoOpenToolDetails}
        item={typedItem}
        timeMeta={timeMeta}
        onOpen={() =>
          onOpenDeferredHistoryItemDetail(
            typedItem,
            translate("chat.webSearchDetails"),
            detailText,
            translate("chat.loadingFullWebSearchDetails"),
            translate("chat.unableToLoadFullWebSearchDetails"),
          )
        }
      />
    );
  }

  if (item.kind === 'fileRead') {
    const typedItem = item as ThreadHistoryItemDto & {
      kind: 'fileRead';
    };
    const detailText =
      typedItem.detailText?.trim() || typedItem.text || translate("chat.fileRead");
    return (
      <FileReadItem
        autoOpen={autoOpenToolDetails}
        item={typedItem}
        timeMeta={timeMeta}
        onOpen={() =>
          onOpenDeferredHistoryItemDetail(
            typedItem,
            translate("chat.fileReadDetails"),
            detailText,
            translate("chat.loadingFullFileReadDetails"),
            translate("chat.unableToLoadFullFileReadDetails"),
          )
        }
      />
    );
  }

  if (item.kind === 'image') {
    return (
      <ImageItem
        threadId={threadId}
        item={
          item as ThreadHistoryItemDto & {
            kind: 'image';
          }
        }
        onOpen={onOpenExpandedText}
        getImageAssetUrl={adapter?.getImageAssetUrl}
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'plan') {
    return (
      <PlanHistoryItem
        item={
          item as ThreadHistoryItemDto & {
            kind: 'plan';
          }
        }
        scrollRootRef={scrollRootRef}
        timeMeta={timeMeta}
        {...(onBeforeMessageResize
          ? { onBeforeResize: onBeforeMessageResize }
          : {})}
      />
    );
  }

  if (item.kind === 'fileChange') {
    const typedItem = item as ThreadHistoryItemDto & {
      kind: 'fileChange';
    };
    const detailText =
      typedItem.detailText?.trim() || typedItem.text || translate("chat.fileChange");
    return (
      <FileChangeItem
        item={typedItem}
        timeMeta={timeMeta}
        onOpen={() =>
          onOpenDeferredHistoryItemDetail(
            typedItem,
            translate("chat.fileChangeDetails"),
            detailText,
            translate("chat.loadingFullFileChangeDetails"),
            translate("chat.unableToLoadFullFileChangeDetails"),
          )
        }
      />
    );
  }

  if (item.kind === 'contextCompaction') {
    return (
      <ContextCompactionItem
        item={
          item as ThreadHistoryItemDto & {
            kind: 'contextCompaction';
          }
        }
        timeMeta={timeMeta}
      />
    );
  }

  if (item.kind === 'hook') {
    return (
      <HookItem
        item={
          item as ThreadHistoryItemDto & {
            kind: 'hook';
          }
        }
        timeMeta={timeMeta}
      />
    );
  }

  return <GenericHistoryItem item={item} timeMeta={timeMeta} />;
});

interface ThreadTurnRowProps {
  peerWorkChildren?: ReactNode;
  peerWorkSteps?: number;
  peerWaitingForWake?: boolean;
  summaryAgentOverride?: (ThreadHistoryItemDto & { kind: 'agentMessage' }) | null;
  nestedPeerWork?: boolean;
  omitAgentId?: string | undefined;
  /** Items shown elsewhere (a wake turn's prompts stand outside its fold). */
  omitItemIds?: ReadonlySet<string> | undefined;
  /** Prompts the reader sent into this task's wake turns: a folded task lists
      them under its work line, like prompts added to a turn while it worked. */
  peerWorkPrompts?: ThreadHistoryItemDto[] | undefined;
  revealTarget?: { itemId: string; key: number } | undefined;
  threadId: string | undefined;
  adapter?: ThreadTimelineAdapter | undefined;
  turn: TimelineTurn;
  absoluteIndex: number;
  isCollapsed: boolean;
  livePlan: LivePlan | null;
  /** The composer shows the running plan, so the transcript does not repeat it. */
  planInComposer?: boolean | undefined;
  liveItems: ThreadHistoryItemDto[] | null;
  liveActivityAt?: string | null;
  liveOutput: string;
  forceActive?: boolean;
  backgroundAgentCount?: number;
  renderTurnNotification?: ((turnId: string) => ReactNode) | undefined;
  onToggleCollapse: (turn: TimelineTurn, currentCollapsed: boolean, loadDetails?: boolean) => void;
  /** Loads a folded turn's operations without opening the turn. */
  onLoadTurnItems?: (turn: TimelineTurn) => void;
  /** Loads all earlier items omitted from a tail-sliced running turn detail. */
  onLoadFullTurnItems?: (turn: TimelineTurn) => void;
  /** True while loading the full turn after the reader clicked "Show earlier steps". */
  loadingFullTurnItems?: boolean;
  /** True while showing a cached thread snapshot before fresh detail arrives. */
  detailRefreshing?: boolean;
  /** Completed turns open as their narration (auto-collapse is off). */
  narrationMode?: boolean;
  deferredItemsLoading?: boolean;
  deferredItemsError?: string | undefined;
  /** The conversation's latest turn, and nothing runs: a failure offers Retry. */
  latest?: boolean;
  onOpenExpandedText: OpenExpandedTextHandler;
  onOpenCommandDetail: OpenCommandDetailHandler;
  onOpenToolCallDetail: OpenToolCallDetailHandler;
  onOpenDeferredHistoryItemDetail: OpenDeferredHistoryItemDetailHandler;
  onSelectArtifact?: SelectArtifactHandler;
  onBeforeMessageResize?: (anchor?: Element | null) => void;
  scrollRootRef: RefObject<HTMLDivElement | null>;
  articleRef?: RefCallback<HTMLElement> | undefined;
}

function isTerminalTurnStatus(status: TimelineTurn['status']) {
  return (
    status === 'completed' || status === 'failed' || status === 'interrupted'
  );
}

function itemCreatedAtMillis(item: ThreadHistoryItemDto) {
  const millis = Date.parse(item.createdAt ?? '');
  return Number.isFinite(millis) ? millis : null;
}

function latestItemTimestamp(items: ThreadHistoryItemDto[]) {
  let latest: number | null = null;
  for (const item of items) {
    const millis = itemCreatedAtMillis(item);
    if (millis === null) {
      continue;
    }
    latest = latest === null ? millis : Math.max(latest, millis);
  }
  return latest;
}

function latestActivityTimestamp(
  startedAt: string | null | undefined,
  items: ThreadHistoryItemDto[],
  liveActivityAt: string | null | undefined,
) {
  const candidates = [
    Date.parse(startedAt ?? ''),
    latestItemTimestamp(items) ?? Number.NaN,
    Date.parse(liveActivityAt ?? ''),
  ].filter(Number.isFinite);

  return candidates.length > 0
    ? new Date(Math.max(...candidates)).toISOString()
    : null;
}

/** "Failed · 1s", "Interrupted · 31s": a turn that did not finish says so
    where a finished one says how long it worked (ui-principles §6). */
function UnfinishedLabel({ status, duration }: { status: 'failed' | 'interrupted'; duration: string | null }) {
  return <>
    <span className={`thread-graph-worked-${status}`}>{translate(status === 'failed' ? 'chat.failed' : 'chat.interrupted')}</span>
    {duration ? <><span className="thread-graph-worked-sep"> · </span>{duration}</> : null}
  </>;
}

/** Sends a failed latest turn's prompt again, beside the word that says it failed. */
function RetryTurn({ prompt }: { prompt: string }) {
  const retry = useContext(TranscriptLogContext)?.retryPrompt;
  const [retrying, setRetrying] = useState(false);
  if (!retry) return null;
  return (
    <button type="button" className="thread-turn-retry" disabled={retrying} aria-busy={retrying || undefined}
      onClick={async () => {
        setRetrying(true);
        try { await retry(prompt); } finally { setRetrying(false); }
      }}>
      <RotateCcw aria-hidden="true" />{translate('chat.retryPrompt')}
    </button>
  );
}

/** How long a turn worked, or null when its times are not known. */
function workedDuration(
  startedAt: string | null | undefined,
  completedAt: string | null | undefined,
  items: ThreadHistoryItemDto[],
) {
  const startMillis = Date.parse(startedAt ?? '');
  const completedMillis = Date.parse(completedAt ?? '');
  const endMillis = Number.isFinite(completedMillis)
    ? completedMillis
    : latestItemTimestamp(items);
  if (
    !Number.isFinite(startMillis) ||
    endMillis === null ||
    endMillis < startMillis
  ) {
    return null;
  }

  // Whole seconds rounded down, like the turn head, so both show the same time.
  const totalSeconds = Math.max(
    1,
    Math.floor((endMillis - startMillis) / 1000),
  );
  return formatDurationSeconds(totalSeconds, { pad: false });
}

export function formatWorkedDuration(...times: Parameters<typeof workedDuration>) {
  const duration = workedDuration(...times);
  return duration ? translate("chat.workedFor", { duration }) : translate("chat.worked");
}

import { TimelineTimeToggle } from './TimelineTimeToggle';



type TurnBodyProps = {
  settled: boolean;
  collapsed: boolean;
  scrollRootRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
};

class TurnBody extends Component<TurnBodyProps> {
  static contextType = ScrollAnchorContext;
  declare context: ContextType<typeof ScrollAnchorContext>;
  private body = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(previous: TurnBodyProps) {
    if (!(this.props.settled && !previous.settled) && !(this.props.collapsed && !previous.collapsed)) return null;
    const viewport = this.props.scrollRootRef.current?.getBoundingClientRect();
    const reply = this.body.current?.querySelector(':scope > [data-role="assistant"]');
    if (!viewport || !reply) return null;
    const { top, bottom } = reply.getBoundingClientRect();
    return top <= viewport.top && bottom > viewport.top ? { reply, top } : null;
  }

  componentDidUpdate(_previous: TurnBodyProps, _state: unknown, snapshot: { reply: Element; top: number } | null) {
    if (snapshot) this.context.holdReply?.(snapshot.reply, snapshot.top);
  }

  render() {
    return <div ref={this.body} className="thread-graph-turn-collapsed-summary space-y-2">{this.props.children}</div>;
  }
}

function collapsedSummaryMessages(entries: TimelineHistoryEntry[], active: boolean) {
  const itemEntries = entries.filter(
    (entry): entry is TimelineHistoryEntry & { kind: 'item' } =>
      entry.kind === 'item',
  );
  const users = itemEntries
    .map((entry) => entry.item)
    .filter(
      (item): item is ThreadHistoryItemDto & { kind: 'userMessage' } =>
        item.kind === 'userMessage',
    );
  const latestAgent = itemEntries
    .map((entry) => entry.item)
    .reverse()
    .find(
      (item): item is ThreadHistoryItemDto & { kind: 'agentMessage' } =>
        item.kind === 'agentMessage' && item.text.trim().length > 0,
    );
  const hasBackgroundOrigin = (entry: TimelineHistoryEntry): boolean => {
    if (entry.kind === 'agentActivityGroup') return entry.entries.some(hasBackgroundOrigin);
    return entry.kind === 'item' &&
      (entry.item.origin === 'nativeBackgroundWait' || entry.item.origin === 'nativeTaskNotification');
  };
  const hasBackground = entries.some(hasBackgroundOrigin);
  // Keep the latest narration visible while working, including during tools or
  // a background wait. Completed background turns require a confirmed final
  // reply; a completed progress item alone is not proof that the turn finished.
  const summaryAgent = active || !hasBackground
    ? latestAgent
    : (latestAgent?.responsePhase === 'final' ? latestAgent : undefined);
  const hiddenEntries = entries.filter((entry) => {
    if (entry.kind !== 'item') {
      return true;
    }

    return (
      entry.item.kind !== 'userMessage' && entry.item.id !== summaryAgent?.id &&
      // The reader's answers stay in sight when the turn folds.
      !(entry.item.answeredRequest && !isOperationApproval(entry.item.answeredRequest))
    );
  });

  return {
    users,
    latestAgent,
    summaryAgent,
    hiddenEntries,
  };
}

export const ThreadTurnRow = memo(function ThreadTurnRow({
  peerWorkChildren,
  peerWorkSteps = 0,
  peerWaitingForWake,
  summaryAgentOverride,
  nestedPeerWork = false,
  omitAgentId,
  omitItemIds,
  peerWorkPrompts,
  threadId,
  revealTarget,
  adapter,
  turn,
  absoluteIndex,
  isCollapsed,
  livePlan,
  liveItems,
  liveActivityAt = null,
  liveOutput,
  forceActive = false,
  backgroundAgentCount = 0,
  renderTurnNotification,
  onToggleCollapse,
  onLoadTurnItems,
  onLoadFullTurnItems,
  loadingFullTurnItems = false,
  detailRefreshing = false,
  narrationMode = false,
  deferredItemsLoading = false,
  deferredItemsError,
  latest = false,
  onOpenExpandedText,
  onOpenCommandDetail,
  onOpenToolCallDetail,
  onOpenDeferredHistoryItemDetail,
  onSelectArtifact,
  onBeforeMessageResize,
  scrollRootRef,
  articleRef,
  planInComposer = false,
}: ThreadTurnRowProps) {
  const { locale: i18nLocale } = useI18n();
  const showReasoningSummaries = useAppShellNav()?.showReasoningSummaries ?? false;
  const hasLiveActivity =
    Boolean(livePlan) ||
    Boolean(liveOutput) ||
    Boolean(liveItems && liveItems.length > 0);
  const activeForRendering =
    forceActive ||
    isActiveTurnStatus(turn.status) ||
    (hasLiveActivity && !isTerminalTurnStatus(turn.status));
  const activeFooterTurn: TimelineTurn =
    activeForRendering && !isActiveTurnStatus(turn.status)
      ? {
          ...turn,
          status: 'inProgress',
        }
      : turn;
  const mergedItems = useMemo(
    () => mergeLiveTurnItems(turn.items, liveItems),
    [liveItems, turn.items],
  );
  const stepCount = useMemo(
    () => countTurnSteps({ hasDeferredItems: turn.hasDeferredItems, deferredItemCount: turn.deferredItemCount }, mergedItems, turn.items),
    [mergedItems, turn.items, turn.hasDeferredItems, turn.deferredItemCount],
  );
  const lastActivityAt = useMemo(
    () => latestActivityTimestamp(turn.startedAt, mergedItems, liveActivityAt),
    [liveActivityAt, mergedItems, turn.startedAt],
  );
  // The plan reads as the agent last reported it; the transcript does not guess progress.
  const displayedLivePlan = planInComposer ? null : livePlan;
  // Its checklist row stays out of the running turn too; it is in the finished work.
  const planRowInComposer = planInComposer && livePlan && activeForRendering ? `${livePlan.turnId}:plan` : null;
  const visibleLiveOutput = useMemo(
    () => getLiveOutputTailForTurn(liveOutput, mergedItems),
    [liveOutput, mergedItems],
  );
  // A failed turn's error sits on its prompt; a reply that only repeats it is left out.
  const failedWith = turn.status === 'failed' && turn.error ? turn.error : null;
  const preparedItems = useMemo(
    () => prepareTurnItemsForRendering(mergedItems, activeForRendering).filter(item =>
      (showReasoningSummaries || item.kind !== 'reasoning') &&
      // A wake turn hides only the wake prompt the system wrote; the reader's own
      // prompts in it are kept (they render outside the wake's fold).
      !(nestedPeerWork && isWakeEnvelope(item)) && item.id !== omitAgentId && !omitItemIds?.has(item.id) &&
      item.id !== planRowInComposer &&
      !(failedWith && item.kind === 'agentMessage' && echoesFailure(failedWith, item.text))),
    [activeForRendering, mergedItems, showReasoningSummaries, nestedPeerWork, omitAgentId, omitItemIds, failedWith, planRowInComposer],
  );
  // The first prompt started the turn; any later one was added while it worked.
  const prompts = preparedItems.filter(item => item.kind === 'userMessage');
  // A wake turn was started by the wake prompt (hidden): every prompt shown in
  // it was added while it worked and carries that mark.
  const firstPromptId = nestedPeerWork ? mergedItems.find(isWakeEnvelope)?.id ?? '' : prompts[0]?.id;
  // A completed turn's last reply is where a fork from this turn ends.
  const forkReplyId = turn.status === 'completed'
    ? preparedItems.findLast(item => item.kind === 'agentMessage' && item.text.trim())?.id ?? null
    : null;
  const promptContext = useMemo(
    () => firstPromptId || forkReplyId
      ? { firstPromptId: firstPromptId ?? '', error: failedWith, turnId: turn.id, forkReplyId }
      : null,
    [failedWith, firstPromptId, forkReplyId, turn.id],
  );
  const { items: ownItems, work: subagentWork } = useMemo(
    () => splitSubagentWork(withAnsweredRequests(preparedItems, turn.answeredRequests, { allLoaded: !turn.hasDeferredItems && !turn.earlierItemCount, ended: isTerminalTurnStatus(turn.status) })),
    [preparedItems, turn.answeredRequests, turn.hasDeferredItems, turn.earlierItemCount, turn.status],
  );
  // A manual compact happened after the reply, outside the work the
  // reader can fold. Preserve the position of automatic events in the log.
  const { groupedItems, afterReply } = useMemo(() => {
    const manual = (item: ThreadHistoryItemDto) => item.kind === 'contextCompaction' && item.id.startsWith('manual-compact:');
    const afterReply = ownItems.filter(manual);
    const work = afterReply.length ? ownItems.filter(item => !manual(item)) : ownItems;
    return { groupedItems: groupTimelineHistoryItems(work), afterReply };
  }, [ownItems]);
  const autoOpenLatestToolDetails =
    activeForRendering;
  const turnTimeLabel = formatShortTimestamp(turn.startedAt);
  const turnTimeTitle = formatLongTimestamp(turn.startedAt);
  const visibleLiveHookPrompt = useMemo(
    () => parseHookPromptText(visibleLiveOutput),
    [visibleLiveOutput, i18nLocale],
  );
  const readingStateKey = useThreadReadingStateKey();
  const [expandedGroups, setExpandedGroupsState] = useState<Record<string, boolean>>(
    () => readTurnReadingState(readingStateKey, 'expandedGroups')?.[turn.id] ?? {},
  );
  const setExpandedGroups = useCallback(
    (update: Record<string, boolean> | ((current: Record<string, boolean>) => Record<string, boolean>)) => {
      setExpandedGroupsState((current) => {
        const next = typeof update === 'function' ? update(current) : update;
        if (readingStateKey) {
          updateThreadReadingState(readingStateKey, (state) => ({
            ...state,
            expandedGroups: { ...state.expandedGroups, [turn.id]: next },
          }));
        }
        return next;
      });
    },
    [readingStateKey, turn.id],
  );
  // The run a reader opened from a folded turn's narration; null is the last run.
  const [openRunBefore, setOpenRunBeforeState] = useState<string | null | undefined>(
    () => readTurnReadingState(readingStateKey, 'openRunBefore')?.[turn.id],
  );
  const setOpenRunBefore = useCallback(
    (next: string | null | undefined) => {
      setOpenRunBeforeState(next);
      if (!readingStateKey) return;
      updateThreadReadingState(readingStateKey, (state) => {
        const nextMap = { ...state.openRunBefore };
        if (next === undefined) delete nextMap[turn.id];
        else nextMap[turn.id] = next;
        return { ...state, openRunBefore: nextMap };
      });
    },
    [readingStateKey, turn.id],
  );
  // The reader unfolded the turn from its work line: work that is one run opens with it.
  const [openSoleRun, setOpenSoleRun] = usePersistedBoolean('openSoleRun', turn.id, false);
  // Stretches of work opened in a folded turn, by the answer they precede ('end' for the last).
  const [openStretches, setOpenStretchesState] = useState<Set<string>>(
    () => new Set(readTurnReadingState(readingStateKey, 'openStretches')?.[turn.id] ?? []),
  );
  const setOpenStretches = useCallback(
    (update: Set<string> | ((current: Set<string>) => Set<string>)) => {
      setOpenStretchesState((current) => {
        const next = typeof update === 'function' ? update(current) : update;
        if (readingStateKey) {
          updateThreadReadingState(readingStateKey, (state) => {
            const nextMap = { ...state.openStretches };
            if (next.size === 0) delete nextMap[turn.id];
            else nextMap[turn.id] = [...next];
            return { ...state, openStretches: nextMap };
          });
        }
        return next;
      });
    },
    [readingStateKey, turn.id],
  );
  const revealedSearch = useRef<number | null>(null);
  useEffect(() => {
    if (!revealTarget || revealedSearch.current === revealTarget.key) return;
    const keys: string[] = [];
    function contains(entry: TimelineHistoryEntry): boolean {
      if (entry.kind === 'item') return entry.item.id === revealTarget?.itemId;
      const found = entry.kind === 'agentActivityGroup'
        ? entry.entries.some(contains)
        : entry.items.some(item => item.id === revealTarget?.itemId);
      if (found) keys.push(entry.key);
      return found;
    }
    if (groupedItems.some(contains)) {
      revealedSearch.current = revealTarget.key;
      setExpandedGroups(current => ({ ...current, ...Object.fromEntries(keys.map(key => [key, true])) }));
    }
  }, [groupedItems, revealTarget]);

  const toggleGroupedItem = useCallback((groupKey: string, currentExpanded: boolean) => {
    onBeforeMessageResize?.();
    setExpandedGroups((current) => ({
      ...current,
      [groupKey]: !currentExpanded,
    }));
  }, [onBeforeMessageResize]);

  const renderHistoryEntries = (entries: TimelineHistoryEntry[], options?: {
    collapsed?: boolean;
    onExpand?: () => void;
    /** Open the last run of these entries (a stretch of work opened by the reader). */
    openLastRun?: boolean;
  }) => (
    <TimelineHistoryEntries
      entries={entries}
      expandedGroups={options?.collapsed ? {} : expandedGroups}
      onToggleGroupedItem={options?.onExpand ? (key, current) => {
        if (options.collapsed) options.onExpand?.();
        toggleGroupedItem(key, options.collapsed ? false : current);
      } : toggleGroupedItem}
      threadId={threadId}
      scrollRootRef={scrollRootRef}
      onOpenExpandedText={onOpenExpandedText}
      onOpenCommandDetail={onOpenCommandDetail}
      onOpenToolCallDetail={onOpenToolCallDetail}
      onOpenDeferredHistoryItemDetail={onOpenDeferredHistoryItemDetail}
      {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
      fallbackTimestamp={turn.startedAt}
      fallbackTimeLabel={turnTimeLabel}
      fallbackTimeTitle={turnTimeTitle}
      turnStartedAt={turn.startedAt}
      autoOpenLatestToolDetails={autoOpenLatestToolDetails && entries.at(-1)?.key === groupedItems.at(-1)?.key}
      {...(options?.openLastRun ? { openRunBefore: null } : openRunBefore !== undefined ? { openRunBefore } : {})}
      openSoleRun={openSoleRun}
      {...(onSelectArtifact ? { onSelectArtifact } : {})}
      {...(adapter ? { adapter } : {})}
    />
  );
  const historyNode = renderHistoryEntries(groupedItems);
  const compactions = afterReply.map(item => (
    <ContextCompactionItem key={item.id} item={item as ThreadHistoryItemDto & { kind: 'contextCompaction' }} />
  ));
  const liveHookPromptNode = visibleLiveHookPrompt ? (
    <HistoryItemRow
      threadId={threadId}
      item={visibleLiveHookPrompt}
      scrollRootRef={scrollRootRef}
      onOpenExpandedText={onOpenExpandedText}
      onOpenCommandDetail={onOpenCommandDetail}
      onOpenToolCallDetail={onOpenToolCallDetail}
      onOpenDeferredHistoryItemDetail={onOpenDeferredHistoryItemDetail}
      timeLabel={
        turn.startedAt
          ? formatPreciseMessageTimestamp(turn.startedAt)
          : turnTimeLabel
      }
      timeTitle={turnTimeTitle}
      timeMeta={null}
      {...(onSelectArtifact ? { onSelectArtifact } : {})}
      {...(adapter ? { adapter } : {})}
    />
  ) : null;
  const liveOutputNode =
    !visibleLiveHookPrompt && visibleLiveOutput ? (
      <CompactMessageItem
        item={{
          id: 'live-agent-message',
          kind: 'agentMessage',
          text: visibleLiveOutput,
        }}
        scrollRootRef={scrollRootRef}
        timeLabel={
          turn.startedAt
            ? formatPreciseMessageTimestamp(turn.startedAt)
            : turnTimeLabel
        }
        timeTitle={turnTimeTitle}
        streaming
        {...(adapter ? { adapter } : {})}
        {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
      />
    ) : null;
  const suppressStallLabel = Boolean(
    detailRefreshing && !liveActivityAt && !hasLiveActivity,
  );
  const footerNode = activeForRendering ? (
    <TurnStatusBar
      turn={activeFooterTurn}
      variant="footer"
      notificationControl={renderTurnNotification?.(activeFooterTurn.id)}
      lastActivityAt={lastActivityAt}
      backgroundAgentCount={backgroundAgentCount}
      waitingForWake={peerWaitingForWake ?? mergedItems.some(item => item.origin === 'nativeBackgroundWait' && item.status === 'waiting')}
      refreshing={suppressStallLabel}
    />
  ) : null;
  const collapsedSummary = useMemo(
    () => {
      const summary = collapsedSummaryMessages(groupedItems, activeForRendering);
      return summaryAgentOverride === undefined ? summary : {
        ...summary, summaryAgent: summaryAgentOverride ?? undefined,
        hiddenEntries: groupedItems.filter(entry => entry.kind !== 'item' || entry.item.kind !== 'userMessage'),
      };
    },
    [groupedItems, activeForRendering, summaryAgentOverride],
  );
  const awaitingReader = useAwaitingReader().waiting;
  const unfinished = !activeForRendering && (turn.status === 'failed' || turn.status === 'interrupted') ? turn.status : null;
  const unfinishedDuration = unfinished ? workedDuration(turn.startedAt, turn.completedAt, mergedItems) : null;
  const workedLabel = useMemo(
    () => unfinished ? [translate(unfinished === 'failed' ? 'chat.failed' : 'chat.interrupted'), unfinishedDuration].filter(Boolean).join(' · ')
      : turn.status === 'recovering' ? translate("chat.confirmingStatus") : activeForRendering ? translate(awaitingReader ? "workbench.waitingForYou" : "chat.working") : formatWorkedDuration(turn.startedAt, turn.completedAt, mergedItems),
    [activeForRendering, awaitingReader, mergedItems, turn.completedAt, turn.startedAt, turn.status, unfinished, unfinishedDuration, i18nLocale],
  );
  const workedNode = unfinished ? <UnfinishedLabel status={unfinished} duration={unfinishedDuration} /> : workedLabel;
  const hasCollapsedHiddenItems =
    collapsedSummary.hiddenEntries.length > 0 || Boolean(turn.hasDeferredItems) || Boolean(turn.earlierItemCount && turn.earlierItemCount > 0) || Boolean(peerWorkChildren);
  const effectiveCollapsed = isCollapsed && hasCollapsedHiddenItems;
  const visibleSummaryAgent = collapsedSummary.summaryAgent;
  // Once the turn is done its answer is what the reader came for: the narration
  // before it opens on a few lines each, so the answer is near (each expands).
  const narrationPreview = useMemo(() => {
    if (activeForRendering) return () => undefined;
    const messages = mergedItems.filter((item) => item.kind === 'agentMessage' && item.text.trim());
    const answer = visibleSummaryAgent?.id ?? messages.at(-1)?.id;
    const narration = new Set(messages.filter((item) => item.id !== answer).map((item) => item.id));
    return (id: string | undefined) => (id && narration.has(id) ? NARRATION_PREVIEW_CHARS : undefined);
  }, [activeForRendering, mergedItems, visibleSummaryAgent?.id]);
  const answerSections = useMemo(() =>
    groupedItems.some(entry => entry.kind === 'item' && isSubstantiveAnswer(entry.item) && (entry.item.id !== visibleSummaryAgent?.id || Array.from(entry.item.text.trim()).length >= 300))
      ? groupAnswerSections(groupedItems.filter(entry => entry.kind !== 'item' || (entry.item.kind !== 'userMessage' && entry.item.kind !== 'answeredRequest')), visibleSummaryAgent?.id) : null,
    [groupedItems, visibleSummaryAgent?.id]);

  const activityCounts = useMemo(() => turnActivity(turn, mergedItems), [turn, mergedItems]);
  const summaryParts = hasActivity(activityCounts) ? activityParts(activityCounts) : [];
  // A stretch that holds all of the turn's work does not repeat the line's counts.
  const repeatsTurn = (segment: ThreadTurnActivitySegmentDto) => hasActivity(activityCounts) && sameCounts(segmentCounts(segment), activityCounts);
  // The edit counts open the changed files on their own, without opening the work.
  const harnessFileParts = summaryParts.filter(part => FILE_PARTS.has(part.key));
  const workParts = summaryParts.filter(part => !FILE_PARTS.has(part.key));
  const [filesOpen, setFilesOpen] = usePersistedBoolean('turnFilesOpen', turn.id, false);
  const [earlierOpen, setEarlierOpen] = usePersistedBoolean('turnEarlierAnswersOpen', turn.id, false);
  const changedFiles = useMemo(() => turnChangedFiles(turn, mergedItems), [turn, mergedItems]);
  const resolvedFiles = useMemo(
    () => resolveTurnFileSummary({ harnessFileParts, harnessFiles: changedFiles }),
    [harnessFileParts, changedFiles],
  );
  const fileParts = resolvedFiles.fileParts;
  const fileToggleNode = fileParts.length && resolvedFiles.canExpand ? (
    <button
      type="button"
      className="tlog-files-toggle"
      aria-expanded={filesOpen}
      title={translate('chat.logShowFiles')}
      aria-label={fileParts.map(part => part.text).join(' ')}
      onClick={(event) => { onBeforeMessageResize?.(event.currentTarget); setFilesOpen(value => !value); }}
    >
      <ChevronRight className="tlog-files-chev" aria-hidden="true" />
      <span className="tlog-files-full"><Parts parts={fileParts} /></span>
      {/* A phone keeps the line to one row: the edits shrink to "±N" like the other counts. */}
      <span className="tlog-files-compact" aria-hidden="true">±{resolvedFiles.compactCount}</span>
    </button>
  ) : fileParts.length ? (
    <span className="tlog-summary"><span className="tlog-sep" aria-hidden="true">·</span><Parts parts={fileParts} /></span>
  ) : null;
  const changedFilesNode = (
    <Collapse open={filesOpen}>
      <ChangedFiles files={changedFiles} total={activityCounts?.fileCount} />
    </Collapse>
  );
  // Only a finished turn is told from its summary; a working one loads as it streams.
  const story = effectiveCollapsed || !narrationMode || !isTerminalTurnStatus(turn.status) ? null : storySegments(turn);
  // When the turn started, its model and usage open the turn, above its prompt.
  const headNode = (
    <TurnHead turn={turn} active={activeForRendering} added={Math.max(0, prompts.length - 1)}
      {...(onBeforeMessageResize ? { onBeforeResize: onBeforeMessageResize } : {})} />
  );
  // A turn that ended without recording anything (it was cut off before any
  // output reached the Supervisor) still opens: to say so, and why.
  const recordedNothing = isTerminalTurnStatus(turn.status) && !hasCollapsedHiddenItems && !fileParts.length
    && !groupedItems.some(entry => entry.kind !== 'item' || entry.item.kind !== 'userMessage');
  const [emptyOpen, setEmptyOpen] = usePersistedBoolean('turnEmptyOpen', turn.id, false);
  // Retry resends what the reader typed; a wake or delegate envelope is not theirs to resend.
  const retryablePrompt = groupedItems.find((entry): entry is TimelineHistoryEntry & { kind: 'item' } =>
    entry.kind === 'item' && entry.item.kind === 'userMessage' && (!entry.item.origin || entry.item.origin === 'user'))?.item.text ?? null;
  // An interrupted turn's reason sits beside its amber "Interrupted", not at the
  // far end of the head line in failure red (an empty turn says it when opened).
  const interruptedError = turn.status === 'interrupted' && turn.error && !recordedNothing ? describeTurnError(turn.error) : null;
  const interruptedMark = interruptedError
    ? <ErrorMark className="thread-interrupted-mark" message={interruptedError.message} detail={interruptedError.detail ?? undefined} announce={false} />
    : null;
  const retryNode = latest && turn.status === 'failed' && retryablePrompt?.trim() ? <RetryTurn prompt={retryablePrompt} /> : null;
  const terminalWorkedNode =
    isTerminalTurnStatus(turn.status) && !hasCollapsedHiddenItems ? recordedNothing ? (
      <>
        <div className="thread-graph-worked-summary flex w-full items-center gap-2 py-2 text-sm">
          <TranscriptAgentByline />
          <button type="button" className="thread-worked-toggle group flex min-w-0 items-center gap-2 text-left transition"
            aria-expanded={emptyOpen} onClick={(event) => { onBeforeMessageResize?.(event.currentTarget); setEmptyOpen(open => !open); }}>
            <ChevronRight className={`thread-worked-chevron h-4 w-4 shrink-0 transition ${emptyOpen ? 'rotate-90' : ''}`} />
            <span className="thread-graph-worked-label shrink-0">{workedNode}</span>
          </button>
          {retryNode}
          <span className="thread-graph-worked-rule h-px min-w-0 flex-1" aria-hidden="true" />
        </div>
        <Collapse open={emptyOpen}>
          <div className="thread-graph-turn-empty-note" data-failed={turn.error ? true : undefined}>
            <p>{translate('chat.turnRecordedNothing')}</p>
            {turn.error ? <TurnFailureNote error={turn.error} prompt={retryNode ? null : retryablePrompt} /> : null}
          </div>
        </Collapse>
      </>
    ) : (
      // Nothing ran: a quiet note of the time, without the dashed rule that
      // makes a line look like work that opens (ui-principles §5).
      <>
        <div className="thread-graph-worked-summary flex w-full items-center gap-2 py-2 text-sm" data-plain={workParts.length || fileParts.length ? undefined : true}>
          <TranscriptAgentByline />
          <span className="thread-graph-worked-label shrink-0">{workedNode}</span>
          {interruptedMark}{retryNode}
          <ActivitySummary parts={workParts} />
          {fileToggleNode}
          {(workParts.length || fileParts.length) ? (
            <span
              className="thread-graph-worked-rule h-px min-w-0 flex-1"
              aria-hidden="true"
            />
          ) : null}
        </div>
        {changedFilesNode}
      </>
    ) : null;
  const leadingUserCount = groupedItems.findIndex(
    (entry) => !(entry.kind === 'item' && entry.item.kind === 'userMessage'),
  );
  const renderSummaryAgent = (item: ThreadHistoryItemDto & { kind: 'agentMessage' }) => (
    <CompactMessageItem
      key={item.id}
      threadId={threadId}
      item={item}
      streaming={activeForRendering && !isTerminalTurnStatus(turn.status) && (isRunningHistoryStatus(item.status) ||
        (!item.status && liveItems?.some(live => live.id === item.id) === true))}
      scrollRootRef={scrollRootRef}
      timeTitle={item.createdAt ? formatLongTimestamp(item.createdAt) : turnTimeTitle}
      {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
      {...(adapter ? { adapter } : {})}
    />
  );
  // While a folded turn works, the operation after its latest narration says what it is doing now;
  // with sub-agents at work, each of them does. A sub-agent's operation is on its agent's line.
  const currentOperations = useMemo(() => {
    if (!activeForRendering) return NO_ITEMS;
    const agents = ownItems.filter(item => item.kind === 'agentToolCall' && isRunningHistoryStatus(item.status) && !handlesSubagent(item));
    if (agents.length) return agents;
    const narration = visibleSummaryAgent ? mergedItems.findIndex(item => item.id === visibleSummaryAgent.id) : -1;
    const ownIds = new Set(ownItems.map(item => item.id));
    const index = mergedItems.findLastIndex(item => isLogItem(item) && item.kind !== 'reasoning' && ownIds.has(item.id));
    return index > narration ? [mergedItems[index]!] : NO_ITEMS;
  }, [activeForRendering, mergedItems, ownItems, visibleSummaryAgent]);
  // With thinking summaries shown, the latest one says what the working turn is
  // about now: below the folded work line, in the place of the running
  // operation, and only while the work is folded (open, it is in the list).
  // It stays when narration follows it: harnesses think, say what they will do,
  // then run it, so a thought is nearly always older than the latest narration.
  const latestThought = useMemo(() => {
    if (!activeForRendering || !showReasoningSummaries) return null;
    return mergedItems.findLast(item => item.kind === 'reasoning' && item.text.trim()) ?? null;
  }, [activeForRendering, showReasoningSummaries, mergedItems]);
  const logEntries = leadingUserCount < 0 ? [] : groupedItems.slice(leadingUserCount);
  // A finished turn's answer has one place, below its work, folded or open: it
  // never moves into the opening work (where it would vanish for a moment).
  const lastLogEntry = logEntries.at(-1);
  const answerInLog = lastLogEntry?.kind === 'item' && lastLogEntry.item.id === visibleSummaryAgent?.id;
  const finalAnswer = answerInLog || isTerminalTurnStatus(turn.status) ? visibleSummaryAgent : undefined;
  const processEntries = answerInLog ? logEntries.slice(0, -1) : logEntries;
  const showOutside = finalAnswer
    ? effectiveCollapsed || answerInLog || !mergedItems.some(item => item.id === finalAnswer.id)
    : effectiveCollapsed && !answerSections?.some(entry => entry.kind === 'item' && entry.item.id === visibleSummaryAgent?.id);
  // Prompts that started the turn sit above its work line; prompts added while it
  // worked sit below it when folded, so opening or folding the turn never moves
  // what is above the line.
  const leadingPrompts = leadingUserCount < 0 ? collapsedSummary.users.length : leadingUserCount;
  // What the reader said while the turn worked, in the order it was said.
  const saidWhileWorking = [...collapsedSummary.users.slice(leadingPrompts), ...answerItems(turn.answeredRequests), ...(peerWorkPrompts ?? [])]
    .map((item, index) => ({ item, index, at: Date.parse(item.createdAt ?? '') }))
    .sort((a, b) => (a.at - b.at) || (a.index - b.index)).map(({ item }) => item);
  const renderPrompt = (item: ThreadHistoryItemDto) => item.answeredRequest ? <AnsweredRequest key={item.id} record={item.answeredRequest} alone /> : (
    <CompactMessageItem
      key={item.id}
      threadId={threadId}
      item={item as ThreadHistoryItemDto & { kind: 'userMessage' }}
      scrollRootRef={scrollRootRef}
      timeTitle={item.createdAt ? formatLongTimestamp(item.createdAt) : turnTimeTitle}
      {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
      {...(adapter ? { adapter } : {})}
    />
  );
  const workNode =
    hasCollapsedHiddenItems ? (
      <>
        {collapsedSummary.users.slice(0, leadingPrompts).map(renderPrompt)}
        <div className="thread-graph-worked-summary flex w-full items-center gap-2 py-2 text-sm">
          <TranscriptAgentByline />
          <button
            type="button"
            className="thread-worked-toggle group flex min-w-0 items-center gap-2 text-left transition"
            onClick={(event) => {
              if (deferredItemsLoading) return;
              onBeforeMessageResize?.(event.currentTarget);
              setOpenSoleRun(effectiveCollapsed);
              onToggleCollapse(turn, effectiveCollapsed);
            }}
            aria-label={translate("chat.turn_6e6e38", { value1: [workedLabel, ...workParts.filter(part => part.count !== undefined).map(part => part.text)].join(translate('chat.countSeparator')), value2: effectiveCollapsed ? translate("chat.expand") : translate("chat.collapse"), value3: absoluteIndex })}
            aria-expanded={!effectiveCollapsed}
            aria-busy={deferredItemsLoading}
            title={deferredItemsLoading ? translate("chat.loadingCompleteHistory") : undefined}
          >
            {/* Loading only turns the chevron into a spinner; the line itself stays put. */}
            {deferredItemsLoading
              ? <span className="tlog-spinner thread-worked-spinner" role="img" aria-label={translate("chat.loadingCompleteHistory")} />
              : <ChevronRight className={`thread-worked-chevron h-4 w-4 shrink-0 transition ${effectiveCollapsed ? '' : 'rotate-90'}`} />}
            <span className="thread-graph-worked-label shrink-0">{workedNode}</span>
            {workParts.length
              ? <ActivitySummary parts={workParts} />
              : fileParts.length || stepCount + peerWorkSteps === 0 ? null : <span className="thread-execution-step-count">{stepCount + peerWorkSteps} {translate("chat.steps")}</span>}
          </button>
          {interruptedMark}{retryNode}
          {fileToggleNode}
          {/* The turn's full history did not load: the line keeps its summary and
              a mark says why; the line, or the mark's Retry, loads it again. */}
          {deferredItemsError ? (
            <ErrorMark message={deferredItemsError} onRetry={() => onToggleCollapse(turn, true, true)} />
          ) : null}
          <span
            className="thread-graph-worked-rule h-px min-w-0 flex-1"
            aria-hidden="true"
          />
        </div>
        {changedFilesNode}
        {effectiveCollapsed ? saidWhileWorking.map(renderPrompt) : null}
        {/* The work: folded into the line above when the turn ends, unfolded on request. */}
        <Collapse open={!effectiveCollapsed}>
          {story ? (
            <div className="thread-execution-timeline is-story">
              {storyBlocks(processEntries, story, answerInLog ? finalAnswer!.id : null).map((block) => block.kind === 'run'
                ? <RunPlaceholder key={`run:${block.segment.before ?? 'end'}`} segment={block.segment} loading={deferredItemsLoading} countsShown={repeatsTurn(block.segment)}
                    onOpen={() => { setOpenRunBefore(block.segment.before); onToggleCollapse(turn, true, true); }} />
                : <Fragment key={block.entry.key}>{renderHistoryEntries([block.entry])}</Fragment>)}
              {peerWorkChildren}
            </div>
          ) : (
            <div className="thread-execution-timeline">
              {turn.earlierItemCount && turn.earlierItemCount > 0 && onLoadFullTurnItems ? (
                <button
                  type="button"
                  className="thread-earlier-answers thread-earlier-turn-items"
                  disabled={loadingFullTurnItems}
                  aria-busy={loadingFullTurnItems}
                  data-testid="thread-earlier-turn-items"
                  onClick={(event) => {
                    onBeforeMessageResize?.(event.currentTarget);
                    onLoadFullTurnItems(turn);
                  }}
                >
                  <ChevronRight className="tlog-chev" aria-hidden="true" />
                  <span>{translate('chat.showEarlierTurnItems', { count: turn.earlierItemCount })}</span>
                  <span className="tlog-rule" aria-hidden="true" />
                </button>
              ) : null}
              {renderHistoryEntries(processEntries)}
              {peerWorkChildren}
            </div>
          )}
        </Collapse>
        {effectiveCollapsed && answerSections ? <div className="thread-answer-sequence">
          {(() => {
            const blocks = foldedAnswerBlocks(answerSections, turn.activity?.segments, finalAnswer?.id);
            // A finished turn with much narration keeps its last answers in view:
            // the earlier ones, with their work, are one line that opens in place.
            const answers = blocks.flatMap((block, index) => block.kind === 'answer' ? [index] : []);
            const cut = !activeForRendering && answers.length > EARLIER_ANSWERS_AFTER ? answers[answers.length - KEPT_ANSWERS]! : 0;
            const earlier = blocks.slice(0, cut);
            const earlierCount = earlier.filter((block) => block.kind === 'answer').length;
            return <>
              {cut > 0 ? (
                <button type="button" className="thread-earlier-answers" aria-expanded={earlierOpen}
                  onClick={(event) => { onBeforeMessageResize?.(event.currentTarget); setEarlierOpen((value) => !value); }}>
                  <ChevronRight className="tlog-chev" aria-hidden="true" />
                  <span>{translate('chat.earlierAnswers', { count: earlierCount })}</span>
                  <span className="tlog-rule" aria-hidden="true" />
                </button>
              ) : null}
              {(cut > 0 && !earlierOpen ? blocks.slice(cut) : blocks).map(block => {
            if (block.kind === 'answer') return (
              <div className="thread-answer-section" key={block.entry.key}>
                {block.entry.item.kind !== 'agentMessage' ? renderHistoryEntries([block.entry]) : <CompactMessageItem threadId={threadId} item={block.entry.item as ThreadHistoryItemDto & { kind: 'agentMessage' }}
                  streaming={block.entry.item.id === visibleSummaryAgent?.id && activeForRendering && isRunningHistoryStatus(block.entry.item.status)}
                  scrollRootRef={scrollRootRef}
                  timeTitle={block.entry.item.createdAt ? formatLongTimestamp(block.entry.item.createdAt) : turnTimeTitle}
                  {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
                  {...(adapter ? { adapter } : {})} />}
              </div>
            );
            // A stretch of work between two answers opens in place, under its line;
            // the rest of the turn stays folded and nothing above it moves.
            const key = block.before ?? 'end';
            const open = openStretches.has(key);
            return (
              <div className="thread-execution-timeline" key={`gap:${key}`}>
                <RunPlaceholder segment={block.stretch} loading={open && deferredItemsLoading} open={open && block.work.length > 0} countsShown={repeatsTurn(block.stretch)}
                  onOpen={() => {
                    setOpenStretches(current => { const next = new Set(current); if (!next.delete(key)) next.add(key); return next; });
                    if (!open && turn.hasDeferredItems) onLoadTurnItems?.(turn);
                  }} />
                {open && block.work.length > 0 ? <div className="thread-stretch-work">{renderHistoryEntries(block.work, { openLastRun: true })}</div> : null}
              </div>
            );
          })}
            </>;
          })()}
        </div> : null}
      </>
    ) : (
      <>
        {renderHistoryEntries(groupedItems.slice(0, leadingPrompts))}
        {terminalWorkedNode}
        {renderHistoryEntries(processEntries)}
      </>
    );
  const turnBody = (
      <TurnBody settled={isTerminalTurnStatus(turn.status)} collapsed={effectiveCollapsed} scrollRootRef={scrollRootRef}>
        {workNode}
        {showOutside && visibleSummaryAgent ? renderSummaryAgent(visibleSummaryAgent) : null}
        {compactions}
        {effectiveCollapsed && latestThought ? <div className="tlog-current is-thought"><LogRow key={latestThought.id} item={latestThought} /></div>
          : effectiveCollapsed && currentOperations.length ? <div className="tlog-current">{currentOperations.map(item => <LogRow key={item.id} item={item} />)}</div> : null}
        {/* The plan and status leave with the work when the turn ends. */}
        <Collapse open={activeForRendering}>
          <GraphChatTurnBody
            footer={footerNode}
            history={null}
            liveHookPrompt={liveHookPromptNode}
            liveOutput={liveOutputNode}
            livePlan={displayedLivePlan}
          />
        </Collapse>
      </TurnBody>
  );

  if (nestedPeerWork) return <AnsweredRequestsContext.Provider value={turn.answeredRequests ?? NO_ANSWERS}><SubagentWorkContext.Provider value={subagentWork}><MessageExpansionScope key={`${readingStateKey ?? threadId ?? ''}:${turn.id}`} turnId={turn.id}>
    <div className="thread-peer-execution">{historyNode}{compactions}{liveHookPromptNode}{liveOutputNode}
      {turn.error ? <ErrorMark message={describeTurnError(turn.error).message} detail={describeTurnError(turn.error).detail ?? undefined} announce={false} /> : null}
    </div>
  </MessageExpansionScope></SubagentWorkContext.Provider></AnsweredRequestsContext.Provider>;

  return (
    <AnsweredRequestsContext.Provider value={turn.answeredRequests ?? NO_ANSWERS}><SubagentWorkContext.Provider value={subagentWork}>
    <MessagePreviewContext.Provider value={narrationPreview}>
    <MessageExpansionScope key={`${readingStateKey ?? threadId ?? ''}:${turn.id}`} turnId={turn.id}>
    <TurnPromptContext.Provider value={promptContext}>
    <GraphChatTurnFrame
      absoluteIndex={absoluteIndex}
      body={turnBody}
      collapsed={effectiveCollapsed}
      collapsedBody={turnBody}
      error={(failedWith && firstPromptId && !nestedPeerWork) || recordedNothing || interruptedMark || !turn.error ? null : describeTurnError(turn.error).message}
      errorDetail={turn.error ? describeTurnError(turn.error).detail : null}
      head={headNode}
      headerStatus={<TurnStatusBar turn={turn} />}
      isActive={activeForRendering}
      status={turn.status}
      refCallback={articleRef}
      startedAt={turn.startedAt}
      timeLabel={turnTimeLabel}
      timeTitle={turnTimeTitle}
      tokenSummary={<TurnTokenSummary turn={turn} />}
    />
    </TurnPromptContext.Provider>
    </MessageExpansionScope>
    </MessagePreviewContext.Provider>
    </SubagentWorkContext.Provider></AnsweredRequestsContext.Provider>
  );
});

interface TimelineHistoryEntriesProps {
  entries: TimelineHistoryEntry[];
  expandedGroups: Record<string, boolean>;
  onToggleGroupedItem: (groupKey: string, currentExpanded: boolean) => void;
  /** Open the run before this item (null: the last run), once the turn has loaded. */
  openRunBefore?: string | null;
  /** Open the run when it is the whole of these entries. */
  openSoleRun?: boolean;
  threadId: string | undefined;
  scrollRootRef: RefObject<HTMLDivElement | null>;
  fallbackTimestamp?: string | null | undefined;
  fallbackTimeLabel?: string | null | undefined;
  fallbackTimeTitle?: string | null | undefined;
  turnStartedAt?: string | null | undefined;
  autoOpenLatestToolDetails?: boolean;
  onOpenExpandedText: OpenExpandedTextHandler;
  onOpenCommandDetail: OpenCommandDetailHandler;
  onOpenToolCallDetail: OpenToolCallDetailHandler;
  onOpenDeferredHistoryItemDetail: OpenDeferredHistoryItemDetailHandler;
  onSelectArtifact?: SelectArtifactHandler;
  onBeforeMessageResize?: (anchor?: Element | null) => void;
  adapter?: ThreadTimelineAdapter | undefined;
}

function TimelineHistoryEntries({
  entries,
  expandedGroups,
  onToggleGroupedItem,
  threadId,
  scrollRootRef,
  onOpenExpandedText,
  onOpenCommandDetail,
  onOpenToolCallDetail,
  onOpenDeferredHistoryItemDetail,
  onSelectArtifact,
  onBeforeMessageResize,
  adapter,
  fallbackTimestamp,
  fallbackTimeLabel,
  fallbackTimeTitle,
  turnStartedAt,
  autoOpenLatestToolDetails = false,
  openRunBefore,
  openSoleRun = false,
}: TimelineHistoryEntriesProps) {
  const { locale: i18nLocale } = useI18n();
  const latestEntryKey = entries.at(-1)?.key ?? null;
  const relativeTimeMeta = useCallback(
    (timestamp: string | null | undefined, endTimestamp?: string | null) =>
      timestamp ? (
        <TimelineTimeToggle
          absoluteLabel={formatShortTimestamp(timestamp)}
          timestamp={timestamp}
          endTimestamp={endTimestamp}
          displayMode={endTimestamp ? 'duration' : 'offset'}
          turnStartedAt={turnStartedAt ?? fallbackTimestamp}
        />
      ) : null,
    [fallbackTimestamp, turnStartedAt],
  );

  const renderItem = (item: ThreadHistoryItemDto, key: string) => {
    const timestamp = timestampForHistoryItem(item, fallbackTimestamp ?? null);
    const isUserMessage = item.kind === 'userMessage';
    const isAgentMessage = item.kind === 'agentMessage' || item.kind === 'reasoning';
    const timeLabel = isUserMessage
      ? formatMessageTimestamp(timestamp)
      : isAgentMessage
        ? formatPreciseMessageTimestamp(timestamp)
        : fallbackTimeLabel;
    return (
      <HistoryItemRow
        key={key}
        threadId={threadId}
        item={item}
        scrollRootRef={scrollRootRef}
        // Messages read as one log; their time shows on hover.
        timeLabel={isAgentMessage || isUserMessage ? null : timeLabel}
        timeTitle={item.createdAt ? formatLongTimestamp(timestamp) : fallbackTimeTitle}
        timeMeta={relativeTimeMeta(timestamp)}
        autoOpenToolDetails={autoOpenLatestToolDetails && key === latestEntryKey}
        onOpenExpandedText={onOpenExpandedText}
        onOpenCommandDetail={onOpenCommandDetail}
        onOpenToolCallDetail={onOpenToolCallDetail}
        onOpenDeferredHistoryItemDetail={onOpenDeferredHistoryItemDetail}
        {...(onBeforeMessageResize ? { onBeforeMessageResize } : {})}
        {...(onSelectArtifact ? { onSelectArtifact } : {})}
        {...(adapter ? { adapter } : {})}
      />
    );
  };

  const blocks = logBlocks(entries, autoOpenLatestToolDetails);
  const lastKey = blocks.at(-1)?.key;
  const lastRunKey = blocks.findLast((block) => block.kind === 'run')?.key;
  // Work that is one run opens with the work line the reader just unfolded: its
  // summary would only repeat that line.
  const soleRun = openSoleRun && blocks.length === 1 && blocks[0]!.kind === 'run';
  return (
    <>
      {blocks.map((block, index) => {
        if (block.kind === 'item') {
          // A lone operation between messages is already one line.
          // The latest operation of a working turn shows its edit; earlier ones stay folded.
          return isLogItem(block.item)
            ? <div key={block.key} className="tlog-single"><LogRow item={block.item} defaultOpen={autoOpenLatestToolDetails && block.key === lastKey && opensDiff(block.item)} /></div>
            : renderItem(block.item, block.key);
        }
        // The run a working turn is in stays open; once narration or another run follows, it folds.
        // Its running operations are its last rows (see logBlocks).
        const live = autoOpenLatestToolDetails && blocks.slice(index + 1).every((later) =>
          later.kind === 'item' && isLogItem(later.item) && logStatus(later.item.status) === 'running');
        const next = blocks[index + 1];
        const opened = openRunBefore === null ? block.key === lastRunKey
          : openRunBefore !== undefined && (next?.kind === 'item'
            ? next.item.id === openRunBefore
            // The item it precedes may be the answer, shown below the work.
            : block.key === lastRunKey && !blocks.some(other => other.kind === 'item' && other.item.id === openRunBefore));
        const expanded = expandedGroups[block.key] ?? expandedGroups[block.parentKey] ?? (live || opened || soleRun);
        return (
          <LogRun
            key={block.key}
            items={block.items}
            expanded={expanded}
            live={live}
            onToggle={() => onToggleGroupedItem(block.key, expanded)}
          />
        );
      })}
    </>
  );
}

type FoldedAnswerBlock =
  | { kind: 'answer'; entry: TimelineHistoryEntry & { kind: 'item' } }
  | { kind: 'gap'; before: string | null; stretch: ThreadTurnActivitySegmentDto; work: TimelineHistoryEntry[] };

function entryItems(entry: TimelineHistoryEntry): ThreadHistoryItemDto[] {
  if (entry.kind === 'item') return [entry.item];
  if (entry.kind === 'agentActivityGroup') return entry.entries.flatMap(entryItems);
  return entry.items;
}

/** A folded turn reads as its answers. The work before the first one is the work
    line's; the work between two answers (and after the last) is one counted line,
    from the summary's stretches, else from loaded operations. */
function foldedAnswerBlocks(
  sections: TimelineHistoryEntry[],
  segments: readonly ThreadTurnActivitySegmentDto[] | null | undefined,
  // Rendered after the sequence by the turn itself; the sequence stops before it.
  finalId?: string,
): FoldedAnswerBlock[] {
  const blocks: FoldedAnswerBlock[] = [];
  let previous: string | null = null;
  let work: ThreadHistoryItemDto[] = [];
  let workEntries: TimelineHistoryEntry[] = [];
  const gap = (before: string | null) => {
    if (previous === null) return;
    const stretch = stretchBetween(segments, previous, before) ?? stretchFromItems(work, before);
    if (stretch) blocks.push({ kind: 'gap', before, stretch, work: workEntries });
  };
  for (const entry of sections) {
    if (entry.kind !== 'item') {
      work.push(...entryItems(entry));
      workEntries.push(entry);
      continue;
    }
    gap(entry.item.id);
    if (entry.item.id === finalId) return blocks;
    blocks.push({ kind: 'answer', entry });
    previous = entry.item.id;
    work = [];
    workEntries = [];
  }
  gap(null);
  return blocks;
}

type LogBlock =
  | { kind: 'item'; key: string; item: ThreadHistoryItemDto }
  | { kind: 'run'; key: string; parentKey: string; items: ThreadHistoryItemDto[] };

/** Messages and notices stay in the reading flow; operations between them form runs. */
/**
 * Messages and folds of finished operations. An operation still running stays
 * out of the fold, on its own line after it, while the turn works: a fold sums
 * up what is done. Two running copies of one command (a harness reporting it
 * twice before it settles) show once. A finished turn folds whatever it holds.
 */
function logBlocks(entries: TimelineHistoryEntry[], working = false): LogBlock[] {
  const blocks: LogBlock[] = [];
  const runningShown = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === 'item') {
      blocks.push({ kind: 'item', key: entry.key, item: entry.item });
      continue;
    }
    let run: ThreadHistoryItemDto[] = [];
    let first = true;
    const flush = () => {
      if (run.length === 1) blocks.push({ kind: 'item', key: run[0]!.id, item: run[0]! });
      else if (run.length) blocks.push({ kind: 'run', key: first ? entry.key : `${entry.key}@${run[0]!.id}`, parentKey: entry.key, items: run });
      if (run.length) first = false;
      run = [];
    };
    for (const item of flattenHistoryEntries([entry])) {
      const running = working && isLogItem(item) && logStatus(item.status) === 'running';
      if (running) {
        const same = `${item.kind}\u0000${item.text}`;
        if (runningShown.has(same)) continue;
        runningShown.add(same);
      }
      // A running operation is the last row of its run from the start, so
      // finishing it changes its mark, not where it is: moving it into the run
      // then shifted everything on screen at every step.
      if (isLogItem(item)) run.push(item);
      else {
        flush();
        blocks.push({ kind: 'item', key: item.id, item });
      }
    }
    flush();
  }
  return blocks;
}

function flattenHistoryEntries(entries: TimelineHistoryEntry[]): ThreadHistoryItemDto[] {
  return entries.flatMap((entry) =>
    entry.kind === 'item' ? [entry.item]
      : entry.kind === 'agentActivityGroup' ? flattenHistoryEntries(entry.entries)
        : entry.items);
}

type StoryBlock =
  | { kind: 'entry'; entry: TimelineHistoryEntry }
  | { kind: 'run'; segment: ThreadTurnActivitySegmentDto };

/** A folded turn's summary items in order, each preceded by the work before it. */
function storyBlocks(entries: TimelineHistoryEntry[], segments: ThreadTurnActivitySegmentDto[], answerId: string | null): StoryBlock[] {
  const before = new Map(segments.flatMap((segment) => segment.before ? [[segment.before, segment] as const] : []));
  const blocks: StoryBlock[] = [];
  for (const item of flattenHistoryEntries(entries)) {
    const segment = before.get(item.id);
    if (segment) blocks.push({ kind: 'run', segment });
    blocks.push({ kind: 'entry', entry: { kind: 'item', key: item.id, item } });
  }
  // The work before the answer, which is shown outside the folding part.
  const beforeAnswer = answerId ? before.get(answerId) : undefined;
  if (beforeAnswer) blocks.push({ kind: 'run', segment: beforeAnswer });
  const end = segments.find((segment) => segment.before === null);
  if (end) blocks.push({ kind: 'run', segment: end });
  return blocks;
}
