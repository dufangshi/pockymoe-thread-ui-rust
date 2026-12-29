import type { PromptEditor } from './prompt/document';
import type { RefObject } from 'react';

import { ComposerGoalComposeCard } from './ComposerGoalComposeCard';
import { ComposerModeChips } from './ComposerModeChip';
import type { PermissionMode } from '../permission/permissionMode';
import { ComposerPromptEditor } from './ComposerPromptEditor';
import { ComposerShellPromptInput } from './ComposerShellPromptInput';
import type { ComposerAttachmentDraft, ComposerQuoteDraft, PromptSelectionRange } from './composerUtils';
import type { GraphChatLivePlan } from '../graph-chat/GraphChatTurnBody';

export interface UseComposerPromptSlotsInput {
  isShellView: boolean;
  promptRef: RefObject<PromptEditor | null>;
  prompt: string;
  editorCommand?: number;
  attachments?: ComposerAttachmentDraft[];
  attachmentPreviewUrls?: Record<string, string>;
  pendingSelectionRef?: RefObject<PromptSelectionRange | null>;
  selectionSnapshotRef?: RefObject<PromptSelectionRange | null>;
  /** The quotes the prompt refers to, in its order. */
  quotes?: ComposerQuoteDraft[];
  onQuoteComment?: (clientId: string, comment: string) => void;
  onRemoveQuote?: (clientId: string) => void;
  onClearQuotes?: () => void;
  /** True when a photo is attached while the active model does not read images. */
  hasUnsupportedImage?: boolean;
  /** Whether the active model accepts image attachments. */
  imageSupported?: boolean;
  disabled: boolean;
  promptPlaceholder: string;
  promptPlaceholderHint?: string;
  canInterrupt: boolean;
  interruptLabel: string;
  composerPromptRegionClassName: string;
  graphChatInputClassName: string;
  promptInputClassName: string;
  goalComposeMode: boolean;
  /** The running turn's plan, shown as a chip above the prompt. */
  livePlan?: GraphChatLivePlan | null;
  /** The `@` list that follows the prompt, for screen readers. */
  mention?: { listId: string; activeId: string } | null;
  /** Plan mode is on: a chip above the prompt says so and turns it off. */
  planMode?: boolean;
  permissionMode?: PermissionMode | null;
  onRestoreFullAccess?: () => void;
  settingsBusy?: boolean;
  onExitPlanMode?: () => void;
  /** Fast mode is on: a chip says so and turns it off. */
  fastMode?: boolean;
  onExitFastMode?: (() => void) | undefined;
  /** A goal is running: a chip shows it, opens the goal list and pauses it. */
  activeGoal?: { objective: string } | null;
  onPauseGoal?: (() => void) | undefined;
  onOpenGoals?: (() => void) | undefined;
  goalTokenBudget: string;
  goalLocalError: string | null;
  goalBusy: boolean;
  busy: boolean;
  sendButtonLabel: string;
  sendButtonClassName: string;
  onInterrupt?: () => Promise<void> | void;
  onPromptInput: (text: string, restored: ComposerAttachmentDraft[]) => void;
  onPromptPaste: (files: File[]) => boolean;
  onPromptKeyDown: (event: KeyboardEvent) => void;
  onPromptBlur: () => void;
  onGoalTokenBudgetChange: (value: string) => void;
  onCancelGoal: () => void;
  onShellPromptChange: (value: string) => void;
}

export function useComposerPromptSlots({
  isShellView,
  promptRef,
  prompt,
  editorCommand,
  attachments = [],
  attachmentPreviewUrls = {},
  pendingSelectionRef,
  selectionSnapshotRef,
  quotes = [],
  onQuoteComment,
  onRemoveQuote,
  onClearQuotes,
  hasUnsupportedImage = false,
  imageSupported = true,
  disabled,
  promptPlaceholder,
  promptPlaceholderHint = '',
  canInterrupt,
  interruptLabel,
  composerPromptRegionClassName,
  graphChatInputClassName,
  promptInputClassName,
  goalComposeMode,
  livePlan = null,
  mention = null,
  planMode = false,
  permissionMode = null,
  onRestoreFullAccess,
  settingsBusy = false,
  onExitPlanMode,
  fastMode = false,
  onExitFastMode,
  activeGoal = null,
  onPauseGoal,
  onOpenGoals,
  goalTokenBudget,
  goalLocalError,
  goalBusy,
  busy,
  sendButtonLabel,
  sendButtonClassName,
  onInterrupt,
  onPromptInput,
  onPromptPaste,
  onPromptKeyDown,
  onPromptBlur,
  onGoalTokenBudgetChange,
  onCancelGoal,
  onShellPromptChange,
}: UseComposerPromptSlotsInput) {
  return {
    promptSlot: !isShellView ? (
      <ComposerPromptEditor
        promptRef={promptRef}
        prompt={prompt}
        editorCommand={editorCommand}
        attachments={attachments}
        attachmentPreviewUrls={attachmentPreviewUrls}
        pendingSelectionRef={pendingSelectionRef}
        selectionSnapshotRef={selectionSnapshotRef}
        quotes={quotes}
        {...(onQuoteComment ? { onQuoteComment } : {})}
        {...(onRemoveQuote ? { onRemoveQuote } : {})}
        {...(onClearQuotes ? { onClearQuotes } : {})}
        hasUnsupportedImage={hasUnsupportedImage}
        imageSupported={imageSupported}
        disabled={disabled}
        mention={mention}
        promptPlaceholder={promptPlaceholder}
        promptPlaceholderHint={promptPlaceholderHint}
        composerPromptRegionClassName={composerPromptRegionClassName}
        graphChatInputClassName={graphChatInputClassName}
        onInput={onPromptInput}
        onPaste={onPromptPaste}
        onKeyDown={onPromptKeyDown}
        onBlur={onPromptBlur}
      />
    ) : null,
    goalSlot: goalComposeMode && !isShellView ? (
      <ComposerGoalComposeCard
        tokenBudget={goalTokenBudget}
        error={goalLocalError}
        onTokenBudgetChange={onGoalTokenBudgetChange}
        onCancel={onCancelGoal}
      />
    ) : !isShellView ? (
      <ComposerModeChips
        busy={settingsBusy || goalBusy}
        livePlan={livePlan}
        plan={planMode && onExitPlanMode ? { onExit: onExitPlanMode } : null}
        permission={permissionMode && permissionMode !== 'full' && onRestoreFullAccess ? { mode: permissionMode, onExit: onRestoreFullAccess } : null}
        fast={fastMode && onExitFastMode ? { onExit: onExitFastMode } : null}
        goal={activeGoal && onPauseGoal ? { objective: activeGoal.objective, onPause: onPauseGoal, ...(onOpenGoals ? { onOpen: onOpenGoals } : {}) } : null}
      />
    ) : null,
    shellPromptSlot: isShellView ? (
      <ComposerShellPromptInput
        prompt={prompt}
        promptPlaceholder={promptPlaceholder}
        promptRegionClassName={composerPromptRegionClassName}
        promptInputClassName={promptInputClassName}
        interruptLabel={interruptLabel}
        canInterrupt={canInterrupt}
        sendButtonLabel={sendButtonLabel}
        sendButtonClassName={sendButtonClassName}
        sendDisabled={goalBusy || busy}
        onPromptChange={onShellPromptChange}
        onPromptKeyDown={event => onPromptKeyDown(event.nativeEvent)}
        onInterrupt={onInterrupt}
      />
    ) : null,
  };
}
