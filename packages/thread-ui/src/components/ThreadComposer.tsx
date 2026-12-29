import { translate, useI18n } from '../i18n';
import {
  ClipboardEvent,
  type Dispatch,
  DragEvent,
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  type ReactNode,
  type SetStateAction,
  useMemo,
  useRef,
  useState,
} from 'react';

import type {
  AgentBackendHookCommandTemplateDto,
  AgentBackendManagementSchemaDto,
  AgentBackendToolboxItemSchemaDto,
  AgentSubscriptionUsageDto,
  ThreadUsageLimitDto,
  AgentProviderCapabilitiesDto,
  CollaborationModeDto,
  PromptAttachmentKindDto,
  ProviderHostFileDto,
  CreateThreadHookInput,
  ThreadHooksDto,
  ThreadMcpServersDto,
  ThreadSkillsDto,
  ThreadForkTurnOptionDto,
  ThreadGoalDto,
  ThreadGoalStatusDto,
  ThreadPendingWakeDto,
  ModelOptionDto,
  ThreadContextUsageDto,
  ReasoningEffortDto,
  UpdateThreadHookInput,
  UpdateThreadSettingsInput,
} from '@pockymoe/shared';
import type { ThreadShellControlState } from '../types';
import type { PromptAttachmentUpload } from '../types';
import type {
  McpPanelMode,
  SettingsMenu,
  SlashPanelView,
  SlashPanelState,
} from './composer/types';
import {
  buildComposerSubmitInput,
  buildQuoteInsertionDraft,
  isQuoteDraft,
  removeAllQuotesFromDraft,
  removeQuoteFromDraft,
  setQuoteComment,
  type ComposerQuoteDraft,
  derivePromptDropAction,
  derivePromptFileDragAction,
  derivePromptKeyDownAction,
  derivePromptPasteAction,
  extractFilesFromTransfer,
  composerAgentKey,
  hasTransferFiles,
  normalizePromptText,
  resolveModelSupportsImages,
  tokenizePrompt,
  type ComposerAttachmentDraft,
  type ComposerDraft,
  type ComposerSendShortcut,
} from './composer/composerUtils';
export type { ComposerSendShortcut } from './composer/composerUtils';
import {
  buildComposerClassNames,
  buildComposerControlState,
} from './composer/composerPresentation';
import {
  filterToolboxItemsForCapabilities,
  toolboxItemActionDecision,
  withComposerCommands,
  type ComposerToolboxItem,
} from './composer/composerToolbox';
import {
  type PromptEditor,
  restoreEditorSelection,
  serializeEditorPrompt as serializePromptEditor,
  snapshotEditorSelection,
  textFromClipboardHtml,
} from './composer/contentEditablePrompt';
import type { PermissionMode } from './permission/permissionMode';
import { ComposerFrame } from './composer/ComposerFrame';
import { ComposerPendingQueue, type PausedReason } from './composer/ComposerPendingQueue';
import { ComposerUsageLimit } from './composer/ComposerUsageLimit';
import { ComposerUploadProgress, type ComposerUploadProgressState } from './composer/ComposerUploadProgress';
import { ComposerPendingWakes } from './composer/ComposerPendingWakes';
import { useQuoteSink } from './quotes/QuoteScope';
import { ComposerToolbar } from './composer/ComposerToolbar';
import { ErrorMark } from './copy/ErrorMark';
import type { ThreadContextInspector } from './composer/ComposerContextControl';
import { useComposerAttachments } from './composer/useComposerAttachments';
import { useAttachmentPreviewUrls } from './composer/useAttachmentPreviewUrls';
import { useComposerDraft } from './composer/useComposerDraft';
import { useComposerForkActions } from './composer/useComposerForkActions';
import { orderPickerAgents, type ComposerModelPickerSource } from './composer/modelPicker/modelPickerLogic';
import { useComposerGoal } from './composer/useComposerGoal';
import { useComposerHookConfig } from './composer/useComposerHookConfig';
import { useComposerMcpConfig } from './composer/useComposerMcpConfig';
import { ComposerMentionList, mentionOptionId } from './composer/ComposerMentionList';
import type { ComposerFileSearch } from './composer/fileMentions';
import { useComposerMentions } from './composer/useComposerMentions';
import { usePromptHistory } from './composer/usePromptHistory';
import type { ComposerBranch } from './composer/ComposerBranchLine';
import type { GraphChatLivePlan } from './graph-chat/GraphChatTurnBody';
import { useComposerMenuLifecycle } from './composer/useComposerMenuLifecycle';
import { useComposerPromptDomSync } from './composer/useComposerPromptDomSync';
import { useComposerPromptSlots } from './composer/useComposerPromptSlots';
import { useComposerSettingsActions } from './composer/useComposerSettingsActions';
import { useComposerToolbarProps } from './composer/useComposerToolbarProps';
import { useTouchKeyboard } from './composer/ComposerSheet';

export type ThreadComposerAttachmentPicker = (input: {
  kind: PromptAttachmentKindDto;
  appendAttachments: (
    files: FileList | null,
    kind?: PromptAttachmentKindDto,
  ) => boolean;
  defaultPick: () => void;
}) => void;

export interface ThreadComposerProps {
  activeView: 'chat' | 'shell';
  sendShortcut?: ComposerSendShortcut;
  edgeToEdgeMobile?: boolean;
  busy?: boolean;
  settingsBusy?: boolean;
  compactBusy?: boolean;
  /** A large attachment going to the device; its prompt is sent afterwards. */
  uploadProgress?: ComposerUploadProgressState | null;
  onCancelUpload?: () => void;
  error?: string | null;
  /** The failed send got no answer, so the prompt may have arrived. */
  sendUnconfirmed?: boolean;
  model?: string | null;
  agentLabel?: string | null;
  reasoningEffort?: ReasoningEffortDto | null;
  fastMode?: boolean;
  collaborationMode?: CollaborationModeDto;
  /** What the agent may do without asking (`permissionModeOf`). Shown only with
      a way to change it (`onUpdateSettings`). */
  permissionMode?: PermissionMode | null;
  modelOptions?: ModelOptionDto[];
  contextUsage?: ThreadContextUsageDto | null | undefined;
  /** Reads the thread's context analysis for the context panel. Without it the panel shows the total alone. */
  contextInspector?: ThreadContextInspector | null | undefined;
  capabilities?: AgentProviderCapabilitiesDto | null | undefined;
  /** Session-negotiated image prompt support (used when model metadata does not declare modalities). */
  negotiatedImageCapable?: boolean | null | undefined;
  toolboxItems?: AgentBackendToolboxItemSchemaDto[] | null | undefined;
  hookCommandTemplates?:
    | AgentBackendHookCommandTemplateDto[]
    | null
    | undefined;
  mcpConfigFormat?:
    | AgentBackendManagementSchemaDto['mcpConfigFormat']
    | null
    | undefined;
  followTail?: boolean;
  threadConnected?: boolean;
  shellAvailable?: boolean;
  disabled?: boolean;
  disabledPlaceholder?: string | undefined;
  /** Why sending cannot work right now (the device's connection dropped): the
      send key greys out and says so, while the draft stays editable. */
  sendUnavailableReason?: string | null | undefined;
  /** One muted standing line above the composer, such as whose sign-ins the
      thread runs with when someone else drives it (docs/device-profiles.md). */
  notice?: ReactNode;
  /** What the agent waits for, docked right above the composer (RequestDock). */
  requestSlot?: ReactNode;
  shellControlState?: ThreadShellControlState | null;
  draftPrompt?: string | undefined;
  draftAttachments?: PromptAttachmentUpload[] | undefined;
  onPickAttachment?: ThreadComposerAttachmentPicker | undefined;
  skillsState?: SlashPanelState<ThreadSkillsDto>;
  mcpState?: SlashPanelState<ThreadMcpServersDto>;
  hooksState?: SlashPanelState<ThreadHooksDto>;
  forkTurnOptionsState?: SlashPanelState<ThreadForkTurnOptionDto[]>;
  goalState?: SlashPanelState<ThreadGoalDto | null | undefined>;
  goalHistory?: ThreadGoalDto[];
  onDraftChange?:
    | Dispatch<
        SetStateAction<{
          prompt: string;
          attachments: PromptAttachmentUpload[];
        }>
      >
    | undefined;
  onSubmit: (input: {
    prompt: string;
    attachments?: PromptAttachmentUpload[];
    delivery?: 'steer';
  }) => Promise<boolean | void> | boolean | void;
  onInterrupt?: () => Promise<void> | void;
  onCompact?: () => Promise<void> | void;
  onOpenSkills?: () => Promise<void> | void;
  onOpenMcp?: () => Promise<void> | void;
  onOpenHarness?: (composerFocusOwner?: string) => Promise<void> | void;
  /** Model facts and, for an owner, moving the thread to another agent (picker and fork panel). */
  modelPicker?: ComposerModelPickerSource | undefined;
  onOpenHooks?: () => Promise<void> | void;
  onCreateHook?: (input: CreateThreadHookInput) => Promise<void> | void;
  onUpdateHook?: (input: UpdateThreadHookInput) => Promise<void> | void;
  onTrustHook?: (input: {
    key: string;
    currentHash: string;
  }) => Promise<void> | void;
  onUntrustHook?: (input: { key: string }) => Promise<void> | void;
  onOpenGoal?: () => Promise<void> | void;
  onPrepareGoalSubmit?: (input: {
    objective: string;
    tokenBudget: number | null;
  }) => Promise<boolean | void> | boolean | void;
  onUpdateGoal?: (input: {
    objective?: string | null;
    status?: ThreadGoalStatusDto | null;
    tokenBudget?: number | null;
  }) => Promise<void> | void;
  onOpenForkTurns?: () => Promise<void> | void;
  onForkLatest?: () => Promise<void> | void;
  onForkTurn?: (turnId: string) => Promise<void> | void;
  onReadProviderConfig?:
    | (() => Promise<ProviderHostFileDto> | ProviderHostFileDto)
    | undefined;
  onWriteProviderConfig?:
    | ((content: string) => Promise<ProviderHostFileDto> | ProviderHostFileDto)
    | undefined;
  onToggleFollow?: () => void;
  canJumpToPreviousTurn?: boolean;
  onJumpToPreviousTurn?: () => void;
  canJumpToNextTurn?: boolean;
  onJumpToNextTurn?: () => void;
  subscriptionUsage?: AgentSubscriptionUsageDto | null;
  onUpdateSettings?: (input: UpdateThreadSettingsInput) => Promise<void> | void;
  /** The model menu opened: the host may refresh the model list. */
  onModelMenuOpen?: () => void;
  onToggleView?: () => void;
  onShellCopy?: () => Promise<void> | void;
  onShellControl?: (
    action: 'ctrl_c' | 'ctrl_d' | 'esc' | 'tab' | 'up' | 'down' | 'clear',
  ) => Promise<void> | void;
  canInterrupt?: boolean;
  pendingPrompts?: Array<{
    id: string;
    prompt: string;
    optimistic?: boolean;
    /** Why it waits for the person instead of the running turn. */
    paused?: PausedReason;
  }>;
  onResumePendingPrompt?: (pendingPromptId: string) => Promise<void> | void;
  usageLimit?: ThreadUsageLimitDto | null;
  onUsageLimitResume?: (resume: boolean) => Promise<void> | void;
  onSteerPendingPrompt?: (pendingPromptId: string) => Promise<void> | void;
  onCancelPendingPrompt?: (pendingPromptId: string) => Promise<void> | void;
  pendingWakes?: ThreadPendingWakeDto[];
  /** A small control beside the turn navigation above the composer (the
      Web's Ask aside chip); chat view only. */
  navSlot?: ReactNode;
  /** Finds files of the thread's directory for the `@` list; it answers null
      where the device has no such search or this caller may not read files. */
  onSearchFiles?: ComposerFileSearch | undefined;
  /** The prompts this reader sent in the thread, oldest first (↑ in an empty prompt). */
  promptHistory?: (() => string[]) | undefined;
  /** The checkout the thread works in, beside the tools of an open composer. */
  branch?: ComposerBranch | null | undefined;
  /** Opens a side chat (`/side`); absent where the thread cannot have one. */
  onOpenSideChat?: (() => void) | undefined;
  /** The running turn's plan, as a chip above the prompt. */
  livePlan?: GraphChatLivePlan | null | undefined;
}

export function ThreadComposer({
  activeView,
  sendShortcut = 'ctrlEnter',
  edgeToEdgeMobile = false,
  busy = false,
  settingsBusy = false,
  compactBusy = false,
  uploadProgress = null,
  onCancelUpload,
  error,
  sendUnconfirmed = false,
  model = null,
  agentLabel = null,
  reasoningEffort = null,
  fastMode = false,
  collaborationMode = 'default',
  permissionMode = null,
  modelOptions = [],
  contextUsage = null,
  contextInspector,
  capabilities = null,
  negotiatedImageCapable = null,
  toolboxItems = null,
  hookCommandTemplates = null,
  mcpConfigFormat = 'none',
  followTail = false,
  threadConnected = true,
  shellAvailable = true,
  disabled = false,
  disabledPlaceholder,
  sendUnavailableReason = null,
  notice = null,
  requestSlot = null,
  shellControlState = null,
  draftPrompt,
  draftAttachments,
  onPickAttachment,
  skillsState = {
    status: 'idle',
    data: null,
    error: null,
  },
  mcpState = {
    status: 'idle',
    data: null,
    error: null,
  },
  hooksState = {
    status: 'idle',
    data: null,
    error: null,
  },
  goalState = {
    status: 'idle',
    data: null,
    error: null,
  },
  goalHistory = [],
  forkTurnOptionsState = {
    status: 'idle',
    data: null,
    error: null,
  },
  onDraftChange,
  onSubmit,
  onInterrupt,
  onCompact,
  onOpenSkills,
  onOpenMcp,
  onOpenHooks,
  onOpenHarness,
  modelPicker,
  onCreateHook,
  onUpdateHook,
  onTrustHook,
  onUntrustHook,
  onOpenGoal,
  onPrepareGoalSubmit,
  onUpdateGoal,
  onOpenForkTurns,
  onForkLatest,
  onForkTurn,
  onReadProviderConfig,
  onWriteProviderConfig,
  onToggleFollow,
  canJumpToPreviousTurn,
  onJumpToPreviousTurn,
  canJumpToNextTurn,
  onJumpToNextTurn,
  subscriptionUsage,
  onUpdateSettings,
  onModelMenuOpen,
  onToggleView,
  onShellCopy,
  onShellControl,
  canInterrupt = false,
  pendingPrompts = [],
  onResumePendingPrompt,
  usageLimit = null,
  onUsageLimitResume,
  onSteerPendingPrompt,
  onCancelPendingPrompt,
  pendingWakes = [],
  navSlot,
  onSearchFiles,
  promptHistory,
  branch = null,
  onOpenSideChat,
  livePlan = null,
}: ThreadComposerProps) {
  const { locale: composerLocale } = useI18n();
  const [openMenu, setOpenMenu] = useState<SettingsMenu>(null);
  const [slashPanelView, setSlashPanelView] = useState<SlashPanelView>('root');
  // A `/` typed into an empty prompt stays in the prompt and filters the toolbox
  // by what follows; null when the toolbox was not opened by typing.
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashActive, setSlashActive] = useState(0);
  useEffect(() => {
    if (openMenu !== 'slash' && slashQuery !== null) setSlashQuery(null);
  }, [openMenu, slashQuery]);
  const modelMenuOpened = useRef(onModelMenuOpen);
  modelMenuOpened.current = onModelMenuOpen;
  useEffect(() => {
    if (openMenu === 'model' || openMenu === 'effort') modelMenuOpened.current?.();
  }, [openMenu]);
  const submitInFlightRef = useRef(false);
  // The last send that did not go out: its mark sits by the send key with a
  // retry (docs/ui-principles.md §11), not in the composer's far corner.
  const [sendFailure, setSendFailure] = useState<{ delivery?: 'steer' } | null>(null);
  useEffect(() => { if (!error) setSendFailure(null); }, [error]);
  const [mcpPanelMode, setMcpPanelMode] = useState<McpPanelMode>('list');
  const switching = modelPicker?.switching;
  const crossAgentFork = Boolean(switching?.fork && switching.agents.length > 1);
  const slashCapabilities = useMemo(
    () => ({
      fast: capabilities?.controls.performanceMode ?? false,
      compact: capabilities?.turns.compact ?? false,
      goal: capabilities?.controls.goals ?? false,
      // A fork into another agent needs no native fork (docs/harness-switching.md).
      fork: Boolean(capabilities?.branching.fork && onForkLatest) || crossAgentFork,
      forkFromTurn: Boolean((capabilities?.branching.forkAt ?? capabilities?.branching.resumeAt) && onForkTurn && onOpenForkTurns) || (crossAgentFork && Boolean(onOpenForkTurns)),
      skills: capabilities?.management.skills ?? false,
      mcp: capabilities?.management.mcpStatus ?? false,
      hooks: capabilities?.management.hooks ?? false,
      hostConfigFiles: capabilities?.management.hostConfigFiles ?? false,
      mcpConfigEditing:
        mcpConfigFormat === 'codex-toml' &&
        Boolean(capabilities?.management.hostConfigFiles) &&
        Boolean(onReadProviderConfig) &&
        Boolean(onWriteProviderConfig),
      hookTrust: capabilities?.management.hookTrust ?? false,
      planMode: capabilities?.controls.planMode ?? false,
      liveModelSwitch: capabilities?.controls.liveModelSwitch ?? false,
      autoApproval: capabilities?.controls.autoApproval ?? false,
    }),
    [
      capabilities,
      crossAgentFork,
      onForkLatest,
      onForkTurn,
      onOpenForkTurns,
      mcpConfigFormat,
      onReadProviderConfig,
      onWriteProviderConfig,
    ],
  );
  const currentModel = useMemo(
    () => modelOptions.find((entry) => entry.model === model) ?? null,
    [model, modelOptions],
  );
  const supportedEfforts = currentModel?.supportedReasoningEfforts ?? [];
  // Our own commands open controls this composer shows; each is listed only with them.
  const ownCommands = {
    model: Boolean(onUpdateSettings) && (modelOptions.length > 0 || Boolean(onOpenHarness)),
    effort: Boolean(onUpdateSettings) && supportedEfforts.length > 0,
    permission: Boolean(onUpdateSettings && permissionMode),
    side: Boolean(onOpenSideChat),
  };
  const availableToolboxItems = useMemo(
    () => withComposerCommands(filterToolboxItemsForCapabilities(toolboxItems, slashCapabilities), ownCommands),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the four flags stand for the object
    [slashCapabilities, toolboxItems, composerLocale, ownCommands.model, ownCommands.effort, ownCommands.permission, ownCommands.side],
  );
  const menuRef = useRef<HTMLFormElement | null>(null);
  const promptRef = useRef<PromptEditor | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(
    null,
  );
  const pendingInsertedAttachmentIdsRef = useRef<string[]>([]);
  const selectionSnapshotRef = useRef<{ start: number; end: number } | null>(
    null,
  );
  const renderedPreviewSignatureRef = useRef('');
  const isShellView = activeView === 'shell';
  const touchKeyboard = useTouchKeyboard();
  const canToggleShellView = shellAvailable || isShellView;
  const isMobileShell = Boolean(
    isShellView && shellControlState?.isMobileShell,
  );
  const shellPromptLabel = shellControlState?.promptLabel ?? null;
  const [isDragTargetActive, setIsDragTargetActive] = useState(false);
  const {
    prompt,
    attachments,
    isDraftControlled,
    updateDraft,
    flushControlledDraftToHost,
    captureSubmission,
  } = useComposerDraft({
    isShellView,
    draftPrompt,
    draftAttachments,
    onDraftChange,
  });
  const attachmentPreviewUrls = useAttachmentPreviewUrls({
    attachments,
    isShellView,
  });
  const {
    displayedCollaborationMode,
    updateSettings: handleUpdateSettings,
  } = useComposerSettingsActions({
    collaborationMode,
    onUpdateSettings,
    closeMenu: () => setOpenMenu(null),
  });
  const nativeFork = Boolean(capabilities?.branching.fork && onForkLatest);
  const { forkBusy, forkError, forkLatest, forkTurn, forkAgentId, setForkAgentId } = useComposerForkActions({
    slashPanelView,
    onForkLatest,
    onForkTurn,
    switching,
    nativeFork,
    closeMenu: () => setOpenMenu(null),
  });
  const forkAgents = switching && crossAgentFork && forkAgentId ? {
    agents: orderPickerAgents(switching.agents, switching.currentAgentId).filter((entry) => nativeFork || entry.id !== switching.currentAgentId),
    value: forkAgentId,
    currentAgentId: switching.currentAgentId,
    onChange: setForkAgentId,
  } : null;
  const {
    hooksPanelMode,
    hookScope,
    hookEventName,
    hookMatcher,
    hookCommand,
    hookTimeoutSec,
    hookStatusMessage,
    editingHookTarget,
    hookConfigBusy,
    hookConfigError,
    hookConfigSuccess,
    setHooksPanelMode,
    setEditingHookTarget,
    setHookScope,
    setHookEventName,
    setHookMatcher,
    setHookCommand,
    setHookTimeoutSec,
    setHookStatusMessage,
    clearHookConfigStatus,
    resetHookForm,
    startEditingHook,
    saveHook,
    trustHook,
    untrustHook,
  } = useComposerHookConfig({
    slashPanelView,
    hookCommandTemplates,
    onCreateHook,
    onUpdateHook,
    onTrustHook,
    onUntrustHook,
  });
  const {
    goalComposeMode,
    goalTokenBudget,
    goalBusy,
    goalLocalError,
    setGoalTokenBudget,
    submitGoal,
    enterGoalComposeMode,
    exitGoalComposeMode,
  } = useComposerGoal({
    prompt,
    goalTokenBudgetSource: goalState.data,
    promptRef,
    onOpenGoal,
    onPrepareGoalSubmit,
    onUpdateGoal,
    updateDraft,
    closeMenu: () => setOpenMenu(null),
    resetSlashPanel: () => setSlashPanelView('root'),
  });
  const {
    mcpHttpName,
    mcpHttpUrl,
    mcpRawBlock,
    mcpConfigPath,
    mcpConfigBusy,
    mcpConfigError,
    mcpConfigSuccess,
    setMcpHttpName,
    setMcpHttpUrl,
    setMcpRawBlock,
    clearMcpConfigStatus,
    prepareRawMcpBlock,
    saveHttpMcp,
    saveRawMcpBlock,
  } = useComposerMcpConfig({
    hostConfigFilesAvailable: slashCapabilities.hostConfigFiles,
    onReadProviderConfig,
    onWriteProviderConfig,
    setMcpPanelMode,
    onOpenMcp,
  });
  const { copiedSkillName, copySkillInvokeName } = useComposerMenuLifecycle({
    openMenu,
    setOpenMenu,
    slashPanelView,
    setSlashPanelView,
    setMcpPanelMode,
    clearMcpConfigStatus,
    clearHookConfigStatus,
  });

  const setPrompt = useCallback((
    next:
      | string
      | ((
          current: string,
          attachments: ComposerAttachmentDraft[],
        ) => {
          prompt: string;
          attachments?: ComposerAttachmentDraft[];
        }),
  ) => {
    updateDraft((current) => {
      if (typeof next === 'function') {
        const resolved = next(current.prompt, current.attachments);
        return {
          prompt: resolved.prompt,
          attachments: resolved.attachments ?? current.attachments,
        };
      }

      return {
        prompt: next,
        attachments: current.attachments,
      };
    });
  }, [updateDraft]);

  const effectiveModelOption = useMemo(
    () =>
      currentModel ??
      (!model || model === 'default'
        ? modelOptions.find((entry) => entry.isDefault) ?? null
        : null),
    [currentModel, model, modelOptions],
  );
  const modelSupportsImages = resolveModelSupportsImages(
    effectiveModelOption,
    negotiatedImageCapable,
  );
  const hasUnsupportedImage =
    !isShellView &&
    !modelSupportsImages &&
    attachments.some(
      (attachment) =>
        attachment.kind === 'photo' && prompt.includes(attachment.placeholder),
    );
  const subscriptionUsageModel = useMemo(
    () => (model || currentModel?.displayName ? { id: model, displayName: currentModel?.displayName ?? null } : null),
    [model, currentModel?.displayName],
  );
  const agent = composerAgentKey(agentLabel);
  const promptSegments = useMemo(
    () => tokenizePrompt(prompt, attachments),
    [attachments, prompt],
  );
  const previewSignature = useMemo(
    () =>
      `${modelSupportsImages ? 'img:1' : `img:0:${composerLocale}`}|${Object.entries(attachmentPreviewUrls)
        .sort(([leftId], [rightId]) => leftId.localeCompare(rightId))
        .map(([clientId, previewUrl]) => `${clientId}:${previewUrl}`)
        .join('|')}`,
    [attachmentPreviewUrls, composerLocale, modelSupportsImages],
  );

  function handleToolboxItemClick(
    item: ComposerToolboxItem,
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    event.stopPropagation();
    const decision = toolboxItemActionDecision(item, {
      fastMode,
      goalComposeMode,
    });
    switch (decision.type) {
      case 'toggleFast':
        void handleUpdateSettings({
          fastMode: decision.fastMode,
        });
        break;
      case 'runCompact':
        setOpenMenu(null);
        void onCompact?.();
        break;
      case 'enterGoalCompose':
        enterGoalComposeMode();
        break;
      case 'exitGoalCompose':
        exitGoalComposeMode();
        setOpenMenu(null);
        break;
      case 'openPanel':
        setSlashPanelView(decision.panel);
        if (decision.panel === 'skills') {
          void onOpenSkills?.();
        } else if (decision.panel === 'mcp') {
          void onOpenMcp?.();
        } else if (decision.panel === 'hooks') {
          void onOpenHooks?.();
        }
        break;
      case 'insertPrompt':
        insertPlainTextIntoPrompt(decision.text);
        setSlashPanelView('root');
        setOpenMenu(null);
        break;
      case 'openHarness':
        setOpenMenu(null);
        void onOpenHarness?.(menuRef.current?.dataset.composerFocusOwner);
        break;
      case 'openMenu':
        setOpenMenu(decision.menu);
        break;
      case 'openSideChat':
        setOpenMenu(null);
        onOpenSideChat?.();
        break;
      case 'noop':
        break;
    }
  }

  function snapshotSelection() {
    const editor = promptRef.current;
    return editor ? snapshotEditorSelection(editor) : null;
  }

  const rememberSelection = useCallback(() => {
    const editor = promptRef.current;
    const selection = editor && snapshotEditorSelection(editor);
    if (selection) selectionSnapshotRef.current = selection;
  }, []);

  const restoreSelection = useCallback(
    (selection: { start: number; end: number } | null) => {
      const editor = promptRef.current;
      if (!editor || !selection) {
        return;
      }

      restoreEditorSelection(editor, selection);
    },
    [],
  );

  const serializeEditorPrompt = useCallback(() => {
    const editor = promptRef.current;
    return editor ? serializePromptEditor(editor) : prompt;
  }, [prompt]);

  const { appendAttachments, appendDroppedAttachments } =
    useComposerAttachments({
      prompt,
      attachments,
      updateDraft,
      getSelection: snapshotSelection,
      selectionSnapshotRef,
      pendingSelectionRef,
      pendingInsertedAttachmentIdsRef,
      onInserted: () => setOpenMenu(null),
    });
  const pickAttachment = useCallback(
    (
      kind: PromptAttachmentKindDto,
      inputRef: typeof photoInputRef | typeof fileInputRef,
    ) => {
      rememberSelection();
      dismissPromptFocus();
      if (onPickAttachment) {
        onPickAttachment({
          kind,
          appendAttachments: (files, overrideKind = kind) =>
            appendAttachments(files, overrideKind),
          defaultPick: () => inputRef.current?.click(),
        });
        return;
      }
      inputRef.current?.click();
    },
    [appendAttachments, dismissPromptFocus, onPickAttachment, rememberSelection],
  );

  // Where the caret last was in the prompt. Selecting a passage takes the
  // selection (and focus) away from the prompt, so it is kept as it moves.
  useEffect(() => {
    document.addEventListener('selectionchange', rememberSelection);
    return () => document.removeEventListener('selectionchange', rememberSelection);
  }, [rememberSelection]);
  // A quote from this pane's conversation goes where the caret last was in the
  // prompt (at the end when it never had it), folded or not, focused or not.
  // With a keyboard the caret follows it; a phone keeps its keyboard down, so
  // more passages can be picked first.
  // Several can arrive at once (sent here from another thread): each adds to the last.
  const quotedDraftRef = useRef<ComposerDraft | null>(null);
  useLayoutEffect(() => { quotedDraftRef.current = null; });
  useQuoteSink((quote, options) => {
    if (isShellView) return;
    const clientId = `quote-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const next = buildQuoteInsertionDraft(quotedDraftRef.current ?? { prompt, attachments }, quote, clientId, selectionSnapshotRef.current);
    quotedDraftRef.current = next.draft;
    selectionSnapshotRef.current = { start: next.caret, end: next.caret };
    updateDraft(() => next.draft);
    if (!options?.keepFocus && !(window.matchMedia?.('(pointer: coarse)').matches ?? false)) {
      pendingSelectionRef.current = selectionSnapshotRef.current;
      promptRef.current?.focus({ preventScroll: true });
    }
  });
  const promptQuotes = attachments
    .filter((attachment): attachment is ComposerQuoteDraft => isQuoteDraft(attachment) && prompt.includes(attachment.placeholder))
    .sort((left, right) => prompt.indexOf(left.placeholder) - prompt.indexOf(right.placeholder));

  // Take a queued prompt out of the queue and back into the draft, ahead of what is there.
  async function editPendingPrompt(pendingPromptId: string) {
    const queued = pendingPrompts.find((entry) => entry.id === pendingPromptId);
    if (!queued || !onCancelPendingPrompt) return;
    await onCancelPendingPrompt(pendingPromptId);
    const text = normalizePromptText(queued.prompt);
    updateDraft((current) => ({
      prompt: current.prompt.trim() ? `${text}\n${current.prompt}` : text,
      attachments: current.attachments,
    }));
    pendingSelectionRef.current = { start: text.length, end: text.length };
    selectionSnapshotRef.current = { start: text.length, end: text.length };
    promptRef.current?.focus();
  }

  // The typed `/command` was a request for the tool, not prompt text. The editor
  // still holds it until the next render, so what a tool inserts starts afresh.
  const typedCommandTaken = useRef(false);
  function takeTypedCommand() {
    updateDraft((current) => ({ ...current, prompt: '' }));
    setSlashQuery(null);
    typedCommandTaken.current = true;
    queueMicrotask(() => { typedCommandTaken.current = false; });
  }

  function replacePrompt(text: string, caret: number, mode?: 'held') {
    updateDraft((current) => ({
      prompt: text,
      attachments: current.attachments.filter((attachment) => text.includes(attachment.placeholder)),
    }), mode);
    pendingSelectionRef.current = { start: caret, end: caret };
    selectionSnapshotRef.current = { start: caret, end: caret };
  }

  function insertPlainTextIntoPrompt(text: string) {
    if (!text) {
      return;
    }

    const livePrompt = typedCommandTaken.current ? '' : serializeEditorPrompt();
    const selection = typedCommandTaken.current ? null : snapshotSelection() ?? selectionSnapshotRef.current;
    const start = selection?.start ?? livePrompt.length;
    const end = selection?.end ?? start;
    const normalizedText = normalizePromptText(text);
    const nextPrompt = `${livePrompt.slice(0, start)}${normalizedText}${livePrompt.slice(end)}`;

    updateDraft((current) => ({
      prompt: nextPrompt,
      attachments: current.attachments,
    }));

    const nextCaret = start + normalizedText.length;
    pendingSelectionRef.current = {
      start: nextCaret,
      end: nextCaret,
    };
    selectionSnapshotRef.current = {
      start: nextCaret,
      end: nextCaret,
    };
  }

  // What the editor last reported as its own text, and a way to take in text it
  // gained since without an input event reaching us.
  const editorTextRef = useRef<string | null>(null);
  const handlePromptInputRef = useRef<() => void>(() => {});
  const adoptEditorText = useCallback(() => {
    const editor = promptRef.current;
    const frame = requestAnimationFrame(() => {
      if (editor && promptRef.current === editor && serializePromptEditor(editor) !== prompt) handlePromptInputRef.current();
    });
    return () => cancelAnimationFrame(frame);
  }, [prompt]);
  useComposerPromptDomSync({
    promptRef,
    isShellView,
    prompt,
    promptSegments,
    attachmentPreviewUrls,
    previewSignature,
    imageSupported: modelSupportsImages,
    pendingSelectionRef,
    pendingInsertedAttachmentIdsRef,
    selectionSnapshotRef,
    renderedPreviewSignatureRef,
    serializeEditorPrompt,
    restoreSelection,
    editorTextRef,
    adoptEditorText,
  });

  function dismissPromptFocus() {
    promptRef.current?.blur();
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      document.activeElement.blur();
    }
  }

  async function pasteClipboardIntoPrompt() {
    dismissPromptFocus();
    setOpenMenu(null);

    if (!navigator.clipboard?.readText) {
      return;
    }

    try {
      const clipboardText = await navigator.clipboard.readText();
      insertPlainTextIntoPrompt(clipboardText);
    } catch {
      return;
    }
  }

  async function submitPrompt(delivery?: 'steer') {
    if (submitInFlightRef.current) {
      return;
    }
    // Disconnected: keep the draft and do not try (the key says why).
    if (sendUnavailableReason && !isShellView) {
      return;
    }
    submitInFlightRef.current = true;

    try {
      if (isDraftControlled) {
        flushControlledDraftToHost(true);
      }

      if (goalComposeMode && !isShellView) {
        await submitGoal();
        return;
      }

      const submitInput = buildComposerSubmitInput({
        prompt,
        attachments,
        isShellView,
      });
      if (!submitInput) {
        return;
      }

      const submission = captureSubmission({ prompt, attachments });
      setSendFailure(null);
      try {
        const submitted = await onSubmit({
          ...submitInput,
          ...(!isShellView && delivery ? { delivery } : {}),
        });
        if (submitted === false) {
          submission.cancel();
          if (!isShellView) setSendFailure(delivery ? { delivery } : {});
          return;
        }
        submission.complete();
      } catch (error) {
        submission.cancel();
        if (!isShellView) setSendFailure(delivery ? { delivery } : {});
        throw error;
      }
    } finally {
      submitInFlightRef.current = false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitPrompt();
  }

  // Commands the typed `/query` matches, in toolbox order.
  function slashCommands(query: string) {
    const commands = [
      ...(slashCapabilities.planMode ? ['/plan'] : []),
      ...availableToolboxItems.map(item => item.command),
    ];
    const needle = query.toLowerCase();
    return commands.filter(command => command.slice(1).toLowerCase().startsWith(needle));
  }
  function closeSlashQuery() {
    setSlashQuery(null);
    if (openMenu === 'slash') setOpenMenu(null);
  }

  const mentionListId = useId();
  const mentions = useComposerMentions({
    promptRef,
    onSearchFiles,
    enabled: !isShellView && !disabled && Boolean(onSearchFiles),
    touchKeyboard,
    openMenu,
    setOpenMenu,
    replacePrompt,
  });
  const followSelection = useRef(mentions.onSelection);
  followSelection.current = mentions.onSelection;
  useEffect(() => {
    const follow = () => followSelection.current();
    document.addEventListener('selectionchange', follow);
    return () => document.removeEventListener('selectionchange', follow);
  }, []);
  const history = usePromptHistory({
    getHistory: promptHistory,
    readText: serializeEditorPrompt,
    caretAtEnd: (text) => {
      const caret = snapshotSelection();
      return caret?.start === text.length && caret.end === text.length;
    },
    show: (text) => replacePrompt(text, text.length, 'held'),
  });

  function handlePromptInput() {
    mentions.onInput();
    // The browser owns the composition text and selection until it commits.
    if (promptRef.current?.dataset.imeComposing === 'true') return;
    const nextPrompt = serializeEditorPrompt();
    if (slashQuery !== null) {
      // Anything but `/` and a command name (a space, a path) is prompt text.
      const query = /^\/[\w-]*$/.test(nextPrompt) ? nextPrompt.slice(1) : null;
      if (query === null || slashCommands(query).length === 0) closeSlashQuery();
      else { setSlashQuery(query); setSlashActive(0); }
    }
    history.forget();
    rememberSelection();
    editorTextRef.current = nextPrompt;
    updateDraft((current) => ({
      prompt: nextPrompt,
      attachments: current.attachments.filter((attachment) =>
        nextPrompt.includes(attachment.placeholder),
      ),
    }), 'deferred');
  }

  handlePromptInputRef.current = handlePromptInput;

  function handlePromptPaste(event: ClipboardEvent<PromptEditor>) {
    const files = extractFilesFromTransfer(
      event.clipboardData?.items,
      event.clipboardData?.files,
    );
    const pasteAction = derivePromptPasteAction({
      files,
      plainText: event.clipboardData?.getData('text/plain') ?? '',
      htmlText: event.clipboardData?.getData('text/html') ?? '',
      htmlToText: textFromClipboardHtml,
    });

    if (pasteAction.preventDefault) {
      event.preventDefault();
    }

    if (pasteAction.type === 'insert-text') {
      insertPlainTextIntoPrompt(pasteAction.text);
    } else if (pasteAction.type === 'append-files') {
      appendDroppedAttachments(pasteAction.files);
    }
  }

  function handlePromptDragEnter(event: DragEvent<HTMLElement>) {
    const dragAction = derivePromptFileDragAction(
      hasTransferFiles(event.dataTransfer),
    );

    if (dragAction.preventDefault) {
      event.preventDefault();
    }
    if (dragAction.activateDragTarget) {
      setIsDragTargetActive(true);
    }
  }

  function handlePromptDragOver(event: DragEvent<HTMLElement>) {
    const dragAction = derivePromptFileDragAction(
      hasTransferFiles(event.dataTransfer),
    );

    if (dragAction.preventDefault) {
      event.preventDefault();
    }
    if (dragAction.activateDragTarget && event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (dragAction.activateDragTarget) {
      setIsDragTargetActive(true);
    }
  }

  function handlePromptDragLeave(event: DragEvent<HTMLElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragTargetActive(false);
  }

  function handlePromptDrop(event: DragEvent<HTMLElement>) {
    const files = extractFilesFromTransfer(
      event.dataTransfer?.items,
      event.dataTransfer?.files,
    );
    const dropAction = derivePromptDropAction(files);
    setIsDragTargetActive(false);

    if (dropAction.preventDefault) {
      event.preventDefault();
    }
    if (dropAction.type === 'accept-files') {
      appendDroppedAttachments(dropAction.files ?? []);
    }
  }

  function handlePromptKeyDown(event: KeyboardEvent<PromptEditor>) {
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    if (mentions.onKeyDown(event)) return;
    if (!openMenu && !isShellView && !disabled && !goalComposeMode && attachments.length === 0 && history.onKeyDown(event)) return;
    if (
      activeView === 'chat' &&
      event.key === '/' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !busy &&
      !disabled &&
      availableToolboxItems.length > 0 &&
      serializeEditorPrompt().trim().length === 0
    ) {
      // The slash is typed like any character; the toolbox only follows it.
      setSlashPanelView('root');
      setSlashQuery('');
      setSlashActive(0);
      setOpenMenu('slash');
      return;
    }
    if (openMenu === 'slash' && slashQuery !== null && slashPanelView === 'root') {
      const count = slashCommands(slashQuery).length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (count) setSlashActive(index => (index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeSlashQuery();
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey && count) {
        event.preventDefault();
        const row = document.querySelectorAll<HTMLButtonElement>('[data-slash-row]:not([disabled])')[slashActive];
        row?.click();
        return;
      }
    }

    const keyAction = derivePromptKeyDownAction({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      sendShortcut: isShellView || touchKeyboard ? 'ctrlEnter' : sendShortcut,
      busy,
      disabled,
    });

    if (keyAction.preventDefault) {
      event.preventDefault();
    }
    if (keyAction.submit) {
      void submitPrompt(keyAction.steer ? 'steer' : undefined);
    }
  }

  const {
    promptPlaceholder,
    promptPlaceholderHint,
    interruptLabel,
    sendButtonLabel,
    sendButtonClassName,
    modelControlsDisabled,
    effortControlsDisabled,
    effortControlTitle,
  } = buildComposerControlState({
    goalComposeMode,
    goalBusy,
    threadConnected,
    busy,
    isShellView,
    disabledPlaceholder,
    settingsBusy,
    supportedEffortCount: supportedEfforts.length,
    fastMode,
    sendShortcut: touchKeyboard ? 'ctrlEnter' : sendShortcut,
    touchKeyboard,
    turnRunning: canInterrupt,
  });
  const {
    composerLayerClassName,
    formClassName,
    composerShellClassName,
    composerToolbarClassName,
    composerIconButtonClassName,
    composerMenuClassName,
    composerMenuItemClassName,
    composerInlineToggleClassName,
    composerPanelButtonClassName,
    composerChipButtonClassName,
    composerSendButtonClassName,
    composerPromptRegionClassName,
    promptInputClassName,
    graphChatInputGroupClassName,
    graphChatInputClassName,
  } = buildComposerClassNames({
    isShellView,
    edgeToEdgeMobile,
    isMobileShell,
    openMenu: openMenu !== null,
    isDragTargetActive,
    busy,
  });
  const toolbarProps = useComposerToolbarProps({
    sendUnavailable: !isShellView ? sendUnavailableReason : null,
    sendProgress: uploadProgress
      ? ((uploadProgress.index - 1) + (uploadProgress.total > 0 ? Math.min(1, uploadProgress.loaded / uploadProgress.total) : 1)) / Math.max(1, uploadProgress.count)
      : null,
    slashQuery,
    slashActive,
    isShellView,
    canToggleShellView,
    isMobileShell,
    shellPromptLabel,
    openMenu,
    toolbarClassName: composerToolbarClassName,
    iconButtonClassName: composerIconButtonClassName,
    menuClassName: composerMenuClassName,
    menuItemClassName: composerMenuItemClassName,
    panelButtonClassName: composerPanelButtonClassName,
    chipButtonClassName: composerChipButtonClassName,
    inlineToggleClassName: composerInlineToggleClassName,
    sendButtonBaseClassName: composerSendButtonClassName,
    slashPanelView,
    availableToolboxItems,
    busy,
    settingsBusy,
    compactBusy,
    forkBusy,
    forkError,
    fastMode,
    goalComposeMode,
    goalBusy,
    goalStatus: goalState.data?.status,
    activeView,
    disabled,
    promptEmpty: !prompt.trim() && attachments.length === 0,
    model,
    agent,
    modelOptions,
    contextUsage,
    contextInspector,
    onCompact,
    ...(onOpenHarness ? { onOpenHarness: () => { void onOpenHarness(menuRef.current?.dataset.composerFocusOwner); } } : {}),
    modelPicker,
    forkAgents,
    reasoningEffort,
    supportedEfforts,
    displayedCollaborationMode,
    permissionMode: onUpdateSettings ? permissionMode : null,
    turnRunning: canInterrupt,
    sendButtonLabel,
    sendButtonClassName,
    modelControlsDisabled,
    effortControlsDisabled,
    effortControlTitle,
    forkTurnOptionsState,
    skillsState,
    goalState,
    goalHistory,
    copiedSkillName,
    hooksPanelMode,
    hooksState,
    hookConfigBusy,
    hookConfigError,
    hookConfigSuccess,
    editingHookTarget,
    hookScope,
    hookEventName,
    hookMatcher,
    hookCommand,
    hookTimeoutSec,
    hookStatusMessage,
    mcpPanelMode,
    mcpState,
    mcpConfigPath,
    mcpConfigError,
    mcpConfigSuccess,
    mcpConfigBusy,
    mcpHttpName,
    mcpHttpUrl,
    mcpRawBlock,
    capabilities: {
      compact: slashCapabilities.compact,
      hostConfigFiles: slashCapabilities.hostConfigFiles,
      hookTrust: slashCapabilities.hookTrust,
      mcpConfigEditing: slashCapabilities.mcpConfigEditing,
      planMode: slashCapabilities.planMode,
      forkFromTurn: slashCapabilities.forkFromTurn,
      liveModelSwitch: slashCapabilities.liveModelSwitch,
      autoApproval: slashCapabilities.autoApproval,
    },
    shellControlState,
    onToggleView,
    onDismissPromptFocus: dismissPromptFocus,
    onSetOpenMenu: setOpenMenu,
    onToolboxItemClick: handleToolboxItemClick,
    onRunTyped: takeTypedCommand,
    branch,
    onSetSlashPanelView: setSlashPanelView,
    onViewGoals: onOpenGoal,
    onUpdateGoal,
    onOpenForkTurns: () => onOpenForkTurns?.(),
    onForkLatest: forkLatest,
    onForkTurn: forkTurn,
    onCopySkillInvokeName: copySkillInvokeName,
    onResetHookForm: resetHookForm,
    onSetHooksPanelMode: setHooksPanelMode,
    onClearHookConfigStatus: clearHookConfigStatus,
    onSetEditingHookTarget: setEditingHookTarget,
    onSetHookScope: setHookScope,
    onSetHookEventName: setHookEventName,
    onSetHookMatcher: setHookMatcher,
    onSetHookCommand: setHookCommand,
    onSetHookTimeoutSec: setHookTimeoutSec,
    onSetHookStatusMessage: setHookStatusMessage,
    onSaveHook: saveHook,
    onStartEditingHook: startEditingHook,
    onTrustHook: trustHook,
    onUntrustHook: untrustHook,
    onSetMcpPanelMode: setMcpPanelMode,
    onClearMcpConfigStatus: clearMcpConfigStatus,
    onSetMcpHttpName: setMcpHttpName,
    onSetMcpHttpUrl: setMcpHttpUrl,
    onSetMcpRawBlock: setMcpRawBlock,
    onPrepareRawMcpBlock: prepareRawMcpBlock,
    onSaveHttpMcp: saveHttpMcp,
    onSaveRawMcpBlock: saveRawMcpBlock,
    onPickPhoto: () => pickAttachment('photo', photoInputRef),
    onPickFile: () => pickAttachment('file', fileInputRef),
    onUpdateSettings: (input) => void handleUpdateSettings(input),
    onPasteShell: () => void pasteClipboardIntoPrompt(),
    onCopyShell: () => {
      dismissPromptFocus();
      setOpenMenu(null);
      void onShellCopy?.();
    },
    onClearShell: () => {
      dismissPromptFocus();
      setOpenMenu(null);
      void onSubmit({ prompt: 'clear' });
    },
    onShellControl: (action) => {
      dismissPromptFocus();
      setOpenMenu(null);
      void onShellControl?.(action);
    },
  });
  const {
    promptSlot,
    goalSlot,
    shellPromptSlot,
  } = useComposerPromptSlots({
    isShellView,
    promptRef,
    prompt,
    quotes: promptQuotes,
    onQuoteComment: (clientId, comment) => updateDraft((current) => setQuoteComment(current, clientId, comment)),
    onRemoveQuote: (clientId) => updateDraft((current) => removeQuoteFromDraft(current, clientId)),
    onClearQuotes: () => updateDraft((current) => removeAllQuotesFromDraft(current)),
    hasUnsupportedImage,
    imageSupported: modelSupportsImages,
    disabled,
    promptPlaceholder,
    promptPlaceholderHint,
    canInterrupt,
    interruptLabel,
    composerPromptRegionClassName,
    graphChatInputClassName,
    promptInputClassName,
    goalComposeMode,
    livePlan,
    mention: mentions.open ? { listId: mentionListId, activeId: mentionOptionId(mentionListId, mentions.active) } : null,
    planMode: displayedCollaborationMode === 'plan',
    permissionMode: onUpdateSettings ? permissionMode : null,
    onRestoreFullAccess: () => { void handleUpdateSettings({ sandboxMode: 'danger-full-access' }); },
    settingsBusy,
    onExitPlanMode: () => { void handleUpdateSettings({ collaborationMode: 'default' }); },
    fastMode: slashCapabilities.fast && fastMode,
    onExitFastMode: () => { void handleUpdateSettings({ fastMode: false }); },
    activeGoal: slashCapabilities.goal && goalState.data?.status === 'active' ? goalState.data : null,
    ...(onUpdateGoal ? { onPauseGoal: () => { void onUpdateGoal({ status: 'paused' }); } } : {}),
    ...(onOpenGoal ? { onOpenGoals: () => { setOpenMenu('slash'); setSlashPanelView('goals'); void onOpenGoal(); } } : {}),
    goalTokenBudget,
    goalLocalError,
    goalBusy,
    busy,
    sendButtonLabel,
    sendButtonClassName,
    onInterrupt,
    onPromptInput: handlePromptInput,
    onPromptPaste: handlePromptPaste,
    onPromptKeyDown: handlePromptKeyDown,
    onPromptKeyUp: rememberSelection,
    onPromptMouseUp: rememberSelection,
    onPromptBlur: () => {
      rememberSelection();
      mentions.onBlur();
      setIsDragTargetActive(false);
      if (isDraftControlled) {
        flushControlledDraftToHost();
      }
    },
    // The whole frame takes dropped files (ComposerFrame `drop`), not only the text.
    onPromptDragEnter: () => undefined,
    onPromptDragOver: () => undefined,
    onPromptDragLeave: () => undefined,
    onPromptDrop: () => undefined,
    onGoalTokenBudgetChange: setGoalTokenBudget,
    onCancelGoal: exitGoalComposeMode,
    onShellPromptChange: setPrompt,
  });

  return (
    <ComposerFrame
      activeView={activeView}
      agent={agent}
      busy={busy}
      layerClassName={composerLayerClassName}
      formClassName={formClassName}
      shellClassName={composerShellClassName}
      inputGroupClassName={graphChatInputGroupClassName}
      error={sendFailure && error ? null : error}
      followTail={followTail}
      photoInputRef={photoInputRef}
      fileInputRef={fileInputRef}
      onAppendAttachments={appendAttachments}
      onToggleFollow={onToggleFollow}
      canJumpToPreviousTurn={canJumpToPreviousTurn}
      onJumpToPreviousTurn={onJumpToPreviousTurn}
      canJumpToNextTurn={canJumpToNextTurn}
      onJumpToNextTurn={onJumpToNextTurn}
      subscriptionUsage={subscriptionUsage}
      subscriptionUsageModel={subscriptionUsageModel}
      onSubmit={handleSubmit}
      formRef={menuRef}
      promptSlot={<>
        {promptSlot}
        {mentions.open ? (
          <ComposerMentionList id={mentionListId} files={mentions.files} query={mentions.query} active={mentions.active}
            menuClassName={composerMenuClassName} menuItemClassName={composerMenuItemClassName}
            onActive={mentions.setActive} onPick={mentions.pick} />
        ) : null}
      </>}
      cornerSlot={!isShellView && pendingWakes.length > 0 ? <ComposerPendingWakes wakes={pendingWakes} /> : null}
      navSlot={isShellView ? null : navSlot}
      pendingQueueSlot={
        <>
          {isShellView ? null : requestSlot}
          {notice && !isShellView ? <p className="thread-composer-notice" role="note" data-testid="composer-notice">{notice}</p> : null}
          {uploadProgress ? <ComposerUploadProgress progress={uploadProgress} onCancel={onCancelUpload} /> : null}
          {!isShellView && usageLimit?.resetsAt ? (
            <ComposerUsageLimit limit={usageLimit} {...(onUsageLimitResume ? { onResume: onUsageLimitResume } : {})} />
          ) : null}
          {!isShellView && pendingPrompts.length > 0 ? (
            <ComposerPendingQueue
              prompts={pendingPrompts}
              limitShown={Boolean(usageLimit?.resetsAt)}
              onSteer={onSteerPendingPrompt}
              onCancel={onCancelPendingPrompt}
              {...(onResumePendingPrompt ? { onResume: onResumePendingPrompt } : {})}
              {...(onCancelPendingPrompt ? { onEdit: editPendingPrompt } : {})}
            />
          ) : null}
        </>
      }
      toolbarSlot={
        <ComposerToolbar
          {...toolbarProps}
          canInterrupt={!isShellView && canInterrupt}
          interruptLabel={interruptLabel}
          onInterrupt={onInterrupt}
          sendError={sendUnavailableReason && !isShellView ? (
            // The unavailable reason follows the greyed key (ui-principles §11).
            <ErrorMark kind="unavailable" className="composer-send-error" message={sendUnavailableReason} />
          ) : sendFailure && error ? (
            <ErrorMark
              className="composer-send-error"
              message={translate(sendUnconfirmed ? 'chat.promptUnconfirmed' : 'chat.promptNotSent')}
              detail={error}
              onRetry={() => { void submitPrompt(sendFailure.delivery); }}
            />
          ) : null}
        />
      }
      goalSlot={goalSlot}
      shellPromptSlot={shellPromptSlot}
      drop={isShellView ? undefined : {
        active: isDragTargetActive,
        onDragEnter: handlePromptDragEnter,
        onDragOver: handlePromptDragOver,
        onDragLeave: handlePromptDragLeave,
        onDrop: handlePromptDrop,
      }}
    />
  );
}
