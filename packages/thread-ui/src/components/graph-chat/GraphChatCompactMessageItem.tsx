import { translate, useI18n } from '../../i18n';
import {
  memo,
  type ReactNode,
  type RefObject,
} from 'react';
import { Brain, PencilLine } from 'lucide-react';
import { usePersistedBoolean } from '../timeline/readingStateContext';
import { CopyButton } from '../copy/CopyButton';
import { ForkTurnButton } from './ForkTurnButton';

import type { ThreadHistoryItemDto } from '@pockymoe/shared';
import type { ThreadTimelineAdapter } from '../../adapters';
import { useMessagePresentation } from '../../plugins/useMessagePresentation';
import {
  GraphChatAgentMessageBody,
  GraphChatLinkifiedPlainText,
  GraphChatUserMessageBody,
} from './GraphChatMessageBody';
import { GraphChatMessageFrame } from './GraphChatMessageFrame';
import { parsePromptEnvelope, PromptEnvelopeHeader, PromptNotice } from './PromptEnvelope';
import { formatMessageTimestamp } from '../threadPresentation';
import { useAddedPrompt, useEditTurn, useForkTurn, useTurnFailure } from './turnPrompts';
import { AddedPromptIcon } from '../timeline/AddedPromptIcon';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
} from '../graph-workspace/GraphAccordion';

type GraphChatCompactMessageKind = Extract<
  ThreadHistoryItemDto['kind'],
  'userMessage' | 'agentMessage'
>;

type GraphChatReasoningItem = ThreadHistoryItemDto & { kind: 'reasoning' };

type GraphChatCompactMessage = ThreadHistoryItemDto & {
  kind: GraphChatCompactMessageKind;
  reasoningItems?: GraphChatReasoningItem[] | undefined;
  attachmentPreviewUrls?: Record<string, string> | undefined;
};

function isGraphChatRunningStatus(status?: string | null) {
  if (!status) {
    return false;
  }

  const normalized = status.toLowerCase();
  return (
    normalized.includes('running') ||
    normalized.includes('inprogress') ||
    normalized.includes('in_progress')
  );
}

function GraphChatRunningDots({ tone = 'amber' }: { tone?: 'amber' | 'sky' }) {
  const dotClassName = tone === 'sky' ? 'bg-sky-300/90' : 'bg-amber-200/90';

  return (
    <span className="ml-1.5 inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className={`h-1.5 w-1.5 rounded-full thread-live-progress-dot ${dotClassName}`}
        />
      ))}
    </span>
  );
}

export const GraphChatCompactMessageItem = memo(
  function GraphChatCompactMessageItem({
    threadId,
    item,
    scrollRootRef,
    streaming = false,
    adapter,
    timeLabel,
    timeTitle,
    onBeforeMessageResize,
    variant,
  }: {
    variant?: 'reasoning';
    threadId?: string | undefined;
    item: GraphChatCompactMessage;
    scrollRootRef: RefObject<HTMLDivElement | null>;
    streaming?: boolean;
    adapter?: ThreadTimelineAdapter;
    timeLabel?: ReactNode;
    timeTitle?: string | null | undefined;
    onBeforeMessageResize?: (anchor?: Element | null) => void;
  }) {
  const { locale: i18nLocale } = useI18n();
    const [reasoningOpen, setReasoningOpen] = usePersistedBoolean(
      'messageReasoningOpen',
      item.id,
      false,
    );
    const failure = useTurnFailure(item.id);
    const added = useAddedPrompt(item.id) && item.kind === 'userMessage';
    const editTurnId = useEditTurn(item.id);
    const forkTurnId = useForkTurn(item.id);
    const onForkTurn = item.kind === 'agentMessage' && !streaming && forkTurnId ? adapter?.onForkTurn : undefined;
    const { presentation, text, showingOriginal, showOriginal } = useMessagePresentation({ item, streaming });
    const reasoningItems =
      item.kind === 'agentMessage' ? (item.reasoningItems ?? []) : [];
    const reasoningText = reasoningItems
      .map((entry) => entry.text.trim())
      .filter(Boolean)
      .join('\n\n');
    const queuedLikeStatus =
      item.kind === 'userMessage' &&
      (item.status === 'Steering' ||
        item.status === 'Accepted' ||
        item.status === 'Awaiting response');


    function toggleReasoning() {
      onBeforeMessageResize?.();
      setReasoningOpen((value) => !value);
    }

    const copyLabel = item.kind === 'agentMessage' ? translate('chat.copyAgentReply') : translate('chat.copyPrompt');
    // Fork sits beside copy and appears with it (hover, focus or a tap).
    const copyButton = (
      <>
        {item.kind === 'userMessage' && editTurnId && adapter?.onEditTurn && <button type="button" className="thread-graph-message-copy" aria-label={i18nLocale === 'zh-CN' ? '从这里编辑' : 'Edit from here'} title={i18nLocale === 'zh-CN' ? '从这里编辑' : 'Edit from here'} onClick={() => adapter.onEditTurn?.(editTurnId)}><PencilLine data-icon="edit-from-here" className="h-3.5 w-3.5" aria-hidden="true" /></button>}
        {onForkTurn && forkTurnId ? <ForkTurnButton onFork={() => onForkTurn(forkTurnId)} /> : null}
        <CopyButton value={text} label={copyLabel} className="thread-graph-message-copy" />
      </>
    );

    const hasRunningReasoning = reasoningItems.some((entry) =>
      isGraphChatRunningStatus(entry.status),
    );
    const reasoningToggle =
      item.kind === 'agentMessage' && reasoningText ? (
        <button
          type="button"
          aria-label={
            reasoningOpen ? translate("chat.hideChainOfThought") : translate("chat.showChainOfThought")
          }
          aria-expanded={reasoningOpen}
          title={reasoningOpen ? translate("chat.hideCoT") : translate("chat.showCoT")}
          onClick={toggleReasoning}
          className={`thread-graph-thinking-toggle inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition ${
            reasoningOpen ? 'is-open' : ''
          }`}
        >
          <Brain
            data-icon="think"
            className={`h-3.5 w-3.5 ${hasRunningReasoning ? 'is-running' : ''}`}
          />
          <span>{translate("chat.coT")}</span>
          {hasRunningReasoning ? <GraphChatRunningDots tone="sky" /> : null}
        </button>
      ) : null;

    const reasoning =
      item.kind === 'agentMessage' && reasoningText ? (
        <div className="thread-graph-message-thinking mb-3">
          <Accordion
            type="single"
            collapsible
            value={reasoningOpen ? 'thoughts' : ''}
            className="thread-graph-thinking-accordion w-full border-none"
            onValueChange={(value) => setReasoningOpen(Boolean(value))}
          >
            <AccordionItem value="thoughts" className="border-b-0">
              <AccordionContent className="thread-graph-thinking-content pb-0">
                <pre className="thread-graph-thinking-body my-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border p-3 text-[12px] leading-5">
                  <GraphChatLinkifiedPlainText text={reasoningText} />
                </pre>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      ) : null;

    const envelope = item.kind === 'userMessage' ? parsePromptEnvelope(item.text) : null;
    if (envelope?.type === 'notice') {
      return (
        <GraphChatMessageFrame messageId={item.id} kind={item.kind} variant="notice" timeLabel={timeLabel} timeTitle={timeTitle}>
          <PromptNotice envelope={envelope} />
        </GraphChatMessageFrame>
      );
    }

    return (
      <GraphChatMessageFrame
        messageId={item.id}
        kind={item.kind}
        variant={envelope ? 'envelope' : variant}
        // Execution status belongs to the turn summary, not every emitted reply.
        status={queuedLikeStatus ? item.status : null}
        copyButton={copyButton}
        metaControl={reasoningToggle || presentation ? <>
          {reasoningToggle}
          {presentation && <span className="thread-message-presentation" role="group" aria-label={translate('chat.replyVersion')}>
            {[false, true].map(original => <button
              key={String(original)} type="button" aria-pressed={showingOriginal === original}
              onClick={() => { onBeforeMessageResize?.(); showOriginal(original); }}
            >{original ? presentation.originalLabel : presentation.label}</button>)}
          </span>}
        </> : null}
        reasoning={reasoning}
        timeLabel={timeLabel}
        timeTitle={timeTitle}
        actionsTime={item.createdAt ? formatMessageTimestamp(item.createdAt) : null}
        failure={item.kind === 'userMessage' ? failure : null}
        sender={item.kind === 'userMessage' ? item.sender : null}
        kicker={added && item.createdAt ? (
          <span className="thread-added-prompt" role="img" aria-label={translate('chat.promptAdded', { time: formatMessageTimestamp(item.createdAt) })}
            title={translate('chat.promptAdded', { time: formatMessageTimestamp(item.createdAt) })}>
            <AddedPromptIcon />{formatMessageTimestamp(item.createdAt)}
          </span>
        ) : null}
      >
        {item.kind === 'agentMessage' ? (
          <GraphChatAgentMessageBody
            workspaceRootPath={adapter?.workspaceRootPath}
            resolveWorkspacePath={adapter?.resolveWorkspacePath}
            messageId={item.id}
            text={text}
            scrollRootRef={scrollRootRef}
            streaming={streaming}
            {...(onBeforeMessageResize
              ? { onBeforeResize: onBeforeMessageResize }
              : {})}
            {...(adapter?.onOpenWorkspaceFile
              ? { onOpenWorkspaceFile: adapter.onOpenWorkspaceFile }
              : {})}
            {...(adapter?.resolveHref
              ? { resolveHref: adapter.resolveHref }
              : {})}
            {...(adapter?.resolveHrefPending
              ? { resolveHrefPending: adapter.resolveHrefPending }
              : {})}
          />
        ) : (
          <>
          {envelope?.type === 'peer' ? <PromptEnvelopeHeader envelope={envelope} /> : null}
          <GraphChatUserMessageBody
            messageId={item.id}
            scrollRootRef={scrollRootRef}
            onBeforeResize={onBeforeMessageResize}
            threadId={threadId}
            text={envelope?.type === 'peer' ? envelope.body : item.text}
            attachmentPreviewUrls={item.attachmentPreviewUrls}
            getImageAssetUrl={adapter?.getImageAssetUrl}
            onOpenWorkspaceFile={adapter?.onOpenWorkspaceFile}
          />
          </>
        )}
      </GraphChatMessageFrame>
    );
  },
);
