import type { PromptEditor } from './contentEditablePrompt';
import type {
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  RefObject,
} from 'react';

import { ComposerGoalComposeCard } from './ComposerGoalComposeCard';
import { ComposerModeChips } from './ComposerModeChip';
import type { PermissionMode } from '../permission/permissionMode';
import { ComposerPromptEditor } from './ComposerPromptEditor';
import { ComposerShellPromptInput } from './ComposerShellPromptInput';
import type { ComposerQuoteDraft } from './composerUtils';
import type { GraphChatLivePlan } from '../graph-chat/GraphChatTurnBody';

export interface UseComposerPromptSlotsInput {
  isShellView: boolean;
  promptRef: RefObject<PromptEditor | null>;
  prompt: string;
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
  onPromptInput: () => void;
  onPromptPaste: (event: ClipboardEvent<PromptEditor>) => void;
  onPromptKeyDown: (event: KeyboardEvent<PromptEditor>) => void;
  onPromptKeyUp: () => void;
  onPromptMouseUp: () => void;
  onPromptBlur: () => void;
  onPromptDragEnter: (event: DragEvent<PromptEditor>) => void;
  onPromptDragOver: (event: DragEvent<PromptEditor>) => void;
  onPromptDragLeave: (event: DragEvent<PromptEditor>) => void;
  onPromptDrop: (event: DragEvent<PromptEditor>) => void;
  onGoalTokenBudgetChange: (value: string) => void;
  onCancelGoal: () => void;
  onShellPromptChange: (value: string) => void;
}

export function useComposerPromptSlots({
  isShellView,
  promptRef,
  prompt,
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
  onPromptKeyUp,
  onPromptMouseUp,
  onPromptBlur,
  onPromptDragEnter,
  onPromptDragOver,
  onPromptDragLeave,
  onPromptDrop,
  onGoalTokenBudgetChange,
  onCancelGoal,
  onShellPromptChange,
}: UseComposerPromptSlotsInput) {
  return {
    promptSlot: !isShellView ? (
      <ComposerPromptEditor
        promptRef={promptRef}
        prompt={prompt}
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
        canInterrupt={canInterrupt}
        interruptLabel={interruptLabel}
        composerPromptRegionClassName={composerPromptRegionClassName}
        graphChatInputClassName={graphChatInputClassName}
        onInterrupt={onInterrupt}
        onInput={onPromptInput}
        onPaste={onPromptPaste}
        onKeyDown={onPromptKeyDown}
        onKeyUp={onPromptKeyUp}
        onMouseUp={onPromptMouseUp}
        onBlur={onPromptBlur}
        onDragEnter={onPromptDragEnter}
        onDragOver={onPromptDragOver}
        onDragLeave={onPromptDragLeave}
        onDrop={onPromptDrop}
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
        onPromptKeyDown={
          onPromptKeyDown as unknown as (
            event: KeyboardEvent<HTMLTextAreaElement>,
          ) => void
        }
        onInterrupt={onInterrupt}
      />
    ) : null,
  };
}
