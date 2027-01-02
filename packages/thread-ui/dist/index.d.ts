import * as react from 'react';
import { ReactNode, ButtonHTMLAttributes, RefObject, TouchEvent, MouseEvent, DependencyList, Dispatch, SetStateAction, Component, ErrorInfo, Ref, ComponentType, ForwardRefExoticComponent, RefAttributes, ComponentProps, CSSProperties } from 'react';
import * as _pockymoe_shared from '@pockymoe/shared';
import { PromptAttachmentKindDto, ReasoningEffortDto, ModelOptionDto, ThreadTurnDto, ThreadDto, ContextInspectionDetailDto, ThreadContextInspectionDto, ThreadContextStepsDto, CollaborationModeDto, ThreadContextUsageDto, AgentProviderCapabilitiesDto, AgentBackendToolboxItemSchemaDto, AgentBackendHookCommandTemplateDto, AgentBackendManagementSchemaDto, ThreadSkillsDto, ThreadMcpServersDto, ThreadHooksDto, ThreadForkTurnOptionDto, ThreadGoalDto, CreateThreadHookInput, UpdateThreadHookInput, ThreadGoalStatusDto, ProviderHostFileDto, AgentSubscriptionUsageDto, UpdateThreadSettingsInput, ThreadUsageLimitDto, ThreadPendingWakeDto, ThreadTurnTokenBreakdownDto, ThreadTurnPriceEstimateDto, ThreadGlanceDto, ThreadPendingRequestDto, AgentBackendIdDto, AgentRuntimeStatusDto, RespondThreadActionRequestInput, ThreadHistoryItemDto, ThreadActionRequestDto, ThreadActivityNoteDto, ThreadPendingSteerDto, ThreadHistoryItemDetailDto, ShellStatusDto, ShellSessionDto, ThreadExportTurnOptionsDto, ThreadExportFormatDto, ExportThreadTranscriptInput, ThreadDetailDto, PluginDto, ImportPluginInput } from '@pockymoe/shared';
import { T as ThreadShellControlState$1, P as PromptAttachmentUpload, F as FileChangesLink, S as SettingsSection, a as ThreadTimelineAdapter, b as ThreadWorkspaceAdapter, c as ThreadShellAdapter, d as ThreadGraphWorkspacePanelProps, e as PluginContextValue, f as ThreadDetailUiAdapter, g as ThreadGraphWorkspaceFeatures, h as SettingsPanels, Q as QuoteNote, i as FileChange } from './workspace-panel-D6OJP_9J.js';
export { C as CHANGE_LETTER, D as DescribeThread, j as FileChanges, k as FileChangesContext, l as FileChangesSource, I as InsertQuoteOptions, m as PluginContext, n as PluginProvider, o as PluginProviderAdapter, p as PromptQuote, q as QuoteAnnotation, r as QuoteMenu, s as QuoteNotes, t as QuoteScope, u as QuoteScopeContext, v as SendPromptInput, w as SettingsGroup, x as ShellSocketConnection, y as ShellSocketHandlers, z as SideChatQuote, A as ThreadImageAssetVariant, B as ThreadLinkInfo, W as WorkspaceDocumentSaveInput, E as WorkspaceDocumentSnapshot, G as WorkspaceSaveReceipt, H as WorkspaceTab, J as buildFileChanges, K as changePath, L as clipQuote, M as composeQuotedPrompt, N as createDefaultPluginContextValue, O as flashPlace, R as mergePluginState, U as notesAtLine, V as pluginCapabilities, X as useFileChanges, Y as useQuoteNotes, Z as useQuoteScope } from './workspace-panel-D6OJP_9J.js';
import { TranslationKey } from './i18n.js';
export { DEFAULT_LOCALE, I18nProvider, LOCALE_OPTIONS, LOCALE_STORAGE_KEY, LanguageSwitcher, Locale, SUPPORTED_LOCALES, TranslationValues, detectLocale, formatDate, formatNumber, getLocale, initializeI18n, normalizeLocale, setLocale, t, translate, useI18n } from './i18n.js';
import { P as PluginActionOutputContext, T as ThreadPluginAdapter } from './plugin-types-Bdu-3UkT.js';
export { A as ArtifactRenderContext, F as FrontendPluginModule, I as InlineCodeRenderContext, M as MessagePresentation, a as MessagePresentationContext, b as PluginSettingsContext, c as PluginSettingsContribution, d as PluginSettingsSnapshot, e as ThreadPanelContribution, f as ThreadPluginDto, g as ThreadPluginSettingsInput, h as ThreadPluginSettingsSnapshot, U as UpstreamConnectionHost, i as UpstreamConnectionPickerProps, j as UpstreamConnectionPickerValue, k as UpstreamConnectionProtocol, W as WebPanelContribution } from './plugin-types-Bdu-3UkT.js';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { HighlighterCore } from 'shiki/core';
export { HighlighterCore, ThemedToken } from 'shiki/core';

type CopyState = 'idle' | 'copied' | 'failed';
/** Copies `value`; returns the state to show. Shared by every copy control. */
declare function useCopy(): {
    state: CopyState;
    copy: (value: string) => Promise<boolean>;
};
/** The one copy control: a two-page icon that turns into a check when copied, or
    a red warning with "Copy failed" beside it; either is announced. */
declare function CopyButton({ value, label, className, onCopied }: {
    value: string | (() => string);
    /** What it copies, e.g. "Copy path". */
    label: string;
    className?: string | undefined;
    onCopied?: (() => void) | undefined;
}): react.JSX.Element;

declare function formatFileSize(bytes: number): string;

type ComposerSendShortcut = 'ctrlEnter' | 'enter';
declare function buildComposerAttachmentDrafts({ files, kindForFile, usedPlaceholders, buildClientId, }: {
    files: File[];
    kindForFile: (file: File) => PromptAttachmentKindDto;
    usedPlaceholders: Set<string>;
    buildClientId: () => string;
}): {
    clientId: string;
    kind: PromptAttachmentKindDto;
    originalName: string;
    placeholder: string;
    file: File;
}[];
/** A reasoning effort in the reader's language (docs/ui-principles.md §13);
    a level this build does not know keeps the harness's own word. */
declare function formatReasoningEffortLabel(value: ReasoningEffortDto | null | undefined): string;
/** Whether the active model accepts image inputs.
    Explicit model metadata takes precedence (so switching to a vision model clears
    any warning immediately, even before the harness session restarts); when the
    model carries no declared modalities, fall back to the live session's negotiated
    image prompt capability. Unknown models default to true to avoid false warnings. */
declare function resolveModelSupportsImages(model: Pick<ModelOptionDto, 'input'> | null | undefined, negotiatedImageCapable?: boolean | null): boolean;

type TimelineTurn = Omit<ThreadTurnDto, "status"> & {
    status: ThreadTurnDto["status"] | "sending";
    /** An optimistic turn's request: its row in the server's queue is this turn. */
    clientRequestId?: string | null;
};

/** "claude-opus-5-5" reads "opus 5.5" and "gpt-6-astra" "6 astra": the vendor
    part goes, a date stamp goes, and numbered parts join into a version. */
declare function shortModelName(raw: string): string;

/** A large attachment on its way to the device, before its prompt is sent. */
interface ComposerUploadProgressState {
    name: string;
    loaded: number;
    total: number;
    /** The file's place among those of this prompt, from 1. */
    index: number;
    count: number;
    /** The connection dropped and it will continue by itself. */
    retrying?: boolean;
    /** The prompt that goes once the files are there, on one line, with each
        attachment named. The composer itself is empty meanwhile. */
    preview?: string;
}

/** Clipboard access for the terminal. The async API needs a secure page (https
    or localhost); over plain http, copying falls back to a hidden textarea and
    reading is not possible, so callers offer a paste field instead. */
declare function copyText(text: string): Promise<boolean>;

/** A displayed path: monospace, shortened in the middle (its start and last
    segment stay), with a copy button. Tapping it shows the whole path. */
declare function PathChip({ path, display, copyValue, label, className }: {
    path: string;
    /** What to show when it differs from the path (e.g. `~` for home). */
    display?: string | undefined;
    /** What to copy when it differs from the path. */
    copyValue?: string | undefined;
    /** The copy button's name; "Copy path" by default. */
    label?: string | undefined;
    className?: string | undefined;
}): react.JSX.Element;

/** A file name that shortens in the middle only when it must, keeping its end
    and extension: `very-long-report-na…draft-3.md`. Used by the tree, the file
    tabs and attachments (docs/ui-principles.md §14). */
declare function MiddleName({ name, className, ranges }: {
    name: string;
    className?: string;
    ranges?: ReadonlyArray<{
        start: number;
        end: number;
    }> | undefined;
}): react.JSX.Element;

/**
 * Why something failed, or why a control cannot be used, without a paragraph
 * of red text in the page: a small, quiet exclamation mark that opens the
 * reason (and a Retry, when there is one) in a bubble on a tap. Screen readers
 * still hear the reason when it appears. Put it after the control it explains;
 * a control that cannot be used stays in place, greyed and disabled.
 */
declare function ErrorMark({ message, detail, kind, label, onRetry, retryLabel, retryDisabled, secondaryAction, children, className, announce, tabIndex, }: {
    message: string;
    /** The raw error under a readable message, in small type. */
    detail?: string | undefined;
    /** `unavailable`: the reason a control next to it is disabled. */
    kind?: 'error' | 'unavailable';
    label?: string | undefined;
    onRetry?: (() => void) | undefined;
    retryLabel?: string | undefined;
    retryDisabled?: boolean | undefined;
    /** An alternative recovery, such as opening the verified release's download page. */
    secondaryAction?: {
        label: string;
        onClick(): void;
    } | undefined;
    /** Optional structured details or links rendered inside the bubble below the message. */
    children?: ReactNode | undefined;
    className?: string | undefined;
    /** Say the reason aloud when it appears (an action that just failed). A
        record of an earlier failure (a past turn) is not announced. */
    announce?: boolean;
    tabIndex?: number | undefined;
}): react.JSX.Element;

interface SelectOption {
    value: string | number;
    label: ReactNode;
    disabled?: boolean;
    hidden?: boolean;
    group?: string;
    /** Why a disabled option cannot be chosen: an unavailable mark after it (docs/ui-principles.md §11). */
    disabledReason?: string;
    /** The option's plain text where its label is drawn (a mark, a second line): the closed
        control's tooltip and typing to find an option use it. */
    text?: string;
}
interface SelectProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'defaultValue' | 'onChange' | 'children' | 'name' | 'type' | 'role'> {
    value?: string | number;
    defaultValue?: string | number;
    onValueChange?: (value: string) => void;
    options?: readonly SelectOption[];
    /** Existing option/optgroup JSX is accepted as data, never rendered as native controls. */
    children?: ReactNode;
    name?: string;
    required?: boolean;
    placeholder?: ReactNode;
}
/** Single-value app select. It retains form/label semantics while all option
 * rendering, focus and keyboard behavior belong to the shared menu system. */
declare function Select({ value, defaultValue, onValueChange, options, children, name, required, placeholder, className, disabled, form, onKeyDown, onClick, ...buttonProps }: SelectProps): react.JSX.Element;

/**
 * Keyboard shortcuts by platform (docs/ui-principles.md §19, in the Pockymoe
 * repository). "Mod" is ⌘ on Apple keyboards and Ctrl everywhere else: on a
 * Mac, Ctrl with a letter is a text-editing or terminal key (Ctrl+F moves the
 * caret, Ctrl+K kills the line) and must reach the field untouched.
 */
/** What a key or pointer event says about its modifiers. */
interface ShortcutModifiers {
    metaKey?: boolean;
    ctrlKey?: boolean;
}
/**
 * The desktop client reports its operating system through the host bridge
 * (`capabilities.platform`); that answer wins over the browser's. `null`
 * returns to asking the browser.
 */
declare function setHostPlatform(platform: string | null | undefined): void;
/** macOS, and iOS/iPadOS with a hardware keyboard: the platforms whose command key is ⌘. */
declare function isMacPlatform(): boolean;
/**
 * The platform's command modifier, and not the other platform's: ⌘ without
 * Ctrl on a Mac, Ctrl without ⌘ elsewhere. The caller checks the key, Alt and
 * Shift.
 */
declare function matchesModKey(event: ShortcutModifiers): boolean;
/**
 * The composer's send modifier. The one binding that takes Ctrl or ⌘ on every
 * platform: Ctrl+Enter has no other meaning in a text field on a Mac, and the
 * send setting follows the account across machines
 * (docs/account-composer-shortcuts.md). Labels still name the platform's key.
 */
declare function matchesSendModKey(event: ShortcutModifiers): boolean;
/**
 * A shortcut as this platform writes it: `Mod+F` is ⌘F on a Mac and Ctrl+F
 * elsewhere, `Mod+Shift+Enter` is ⇧⌘Enter and Ctrl+Shift+Enter. Modifiers are
 * `Mod`, `Ctrl`, `Alt` and `Shift`; the last part is the key, written as it
 * should be shown (a single letter is capitalized).
 */
declare function formatShortcut(shortcut: string): string;

/**
 * The keyboard of every app menu (see docs/ui-principles.md §3): focus goes to
 * the first item when it opens; ↑/↓ move and wrap, Home/End jump; Esc closes it
 * and returns focus to the trigger; Tab closes it and moves on.
 */
declare function useMenuKeyboard(menuRef: RefObject<HTMLElement | null>, open: boolean, onClose: (restoreFocus: boolean) => void, itemSelector?: string, replaceSheets?: boolean): void;

/** Closes every open menu and sheet: a surface they led to has opened in the
    page itself (a side chat in the split), not in a window of its own. */
declare function closeSecondaries(): void;

/**
 * A modal window's focus (see docs/ui-principles.md §4): it moves in when the
 * window opens (to `initial`, else the first control), Tab and Shift+Tab stay
 * inside, Esc closes it, and focus returns to what had it before. While a prompt
 * window is open above it (the prompt layer), it leaves focus and keys to it.
 */
declare function useModalFocus(windowRef: RefObject<HTMLElement | null>, open: boolean, onClose?: () => void, initial?: string): void;

/** A touch held still for half a second opens the same menu as a right click or
    the ⋯ button (iOS fires no contextmenu); the click that follows is dropped. */
declare function useLongPress(onLongPress: (point: {
    x: number;
    y: number;
}) => void, delay?: number): {
    onTouchStart(event: TouchEvent): void;
    onTouchMove(event: TouchEvent): void;
    onTouchEnd(event: TouchEvent): void;
    onTouchCancel: () => void;
    onClickCapture(event: MouseEvent): void;
};

/** The app's own confirmation in place of `window.confirm` (see
    docs/ui-principles.md §11): resolves true when confirmed. The caller waits
    for it, so it is drawn in the prompt layer, above the window that asked (§4). */
declare function confirmAsync({ title, description, confirmLabel, cancelLabel, tone, signal }: {
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel?: string;
    tone?: 'danger' | 'primary';
    /** Cancel a native preflight that was aborted in another window. */
    signal?: AbortSignal;
}): Promise<boolean>;

/**
 * The prompt layer (docs/ui-principles.md §4 "层级"): a window that an action
 * already running waits for (unlock, re-verification, grant review,
 * `confirmAsync`) renders here, above every window, sheet, menu, popover and the
 * tour, so the window that started the action can never cover it.
 *
 * One element at the end of <body>, on the browser's top layer as a manual
 * popover (above any z-index, including top-layer menus), with a z-index
 * fallback where popovers are missing. While it holds a window:
 * - a window or menu that opens later is drawn under it; if it took focus,
 *   the prompt's window is mounted again so Radix's focus trap and Esc stack
 *   put it back on top;
 * - other windows' focus traps and Esc handlers yield to it (`isPromptOpen`);
 * - `aria-hidden`/`inert` that another modal sets on the layer is taken off;
 * - among prompts, the newest is on top (document order, not z-index).
 */
declare const PROMPT_LAYER_ATTR = "data-prompt-layer";
/** The layer's element, created on first use. Portal prompt windows into it. */
declare function promptLayerRoot(): HTMLElement;
/** True while a prompt window is open: windows under it leave keys and focus alone. */
declare function isPromptOpen(): boolean;
/** Whether a node is in the prompt layer. */
declare function inPromptLayer(node: EventTarget | null | undefined): boolean;

/** What each navigation status is called (see docs/ui-principles.md §6). */
declare function navigationStatusLabel(status: string): string;
/** The one thread status mark: static open ring, green dot, hollow dot, amber square,
    red diamond or orange hollow square, with its name for assistive technology. */
declare function StatusMark({ status, label }: {
    status: string;
    label?: string | undefined;
}): react.JSX.Element;

declare const agentMonogram: (agent: string) => string;
/** An agent's mark: the theme's art for it (see `useAgentArt`), else a monogram. */
declare function AgentChip({ agent }: {
    agent: string | undefined;
}): react.JSX.Element | null;
/** Marks the chips under `root` whose agent the theme pack draws (`data-art`).
    Read once per agent after structural or theme changes, never per chip on hover. */
declare function useAgentArt(root: RefObject<HTMLElement | null>, deps: DependencyList): void;

/** The Supervisor's placeholder title for a thread nobody has written to yet. */
declare const DEFAULT_THREAD_TITLE = "New thread";
/** A thread's title as shown: the Supervisor's English placeholder in the reader's language. */
declare function displayThreadTitle(title: string): string;
declare function displayThreadTitle(title: string | null | undefined): string | undefined;

interface SlashPanelState<T> {
    status: 'idle' | 'loading' | 'ready' | 'failed';
    data: T | null;
    error: string | null;
}

/** What a thread's agent may do without asking. New threads get `full`. */
type PermissionMode = 'full' | 'auto' | 'ask' | 'read';
declare const PERMISSION_LABEL: Record<PermissionMode, TranslationKey>;
declare function permissionModeOf(thread: Pick<ThreadDto, 'approvalMode' | 'sandboxMode'>): PermissionMode;
/** Whether the agent reviews approvals itself with this model. The device says
    so; a Supervisor that does not know the mode says nothing. */
declare function offersAutoApproval(agentOffers: boolean | null | undefined, models: readonly ModelOptionDto[], model: string | null | undefined): boolean;
/** What the mode means for this agent: each one asks about different things. */
declare function permissionHint(mode: PermissionMode, agent: string | null | undefined): TranslationKey;

type PausedReason = "stopped" | "failed" | "limit" | "interrupted";

/** How the host reads a thread's context analysis, on the thread's own device. */
interface ThreadContextInspector {
    load: (options: {
        detail: ContextInspectionDetailDto;
        refresh?: boolean;
    }) => Promise<ThreadContextInspectionDto>;
    /** The thread's record of model requests, for the trend and statistics views;
        absent where the host cannot ask for it. Resolves to null when the
        device's Supervisor is too old to keep one. */
    loadSteps?: (() => Promise<ThreadContextStepsDto | null>) | undefined;
    /** Opens the setting that turns the analysis on; absent where it cannot be reached. */
    openSettings?: (() => void) | undefined;
    /** Opens where this device's Supervisor is updated; only for who administers it. */
    openUpdate?: (() => void) | undefined;
}

/** An agent the model picker can show: its id on the device and its name. */
interface ModelPickerAgent {
    id: string;
    name: string;
}
/** Facts a row shows beside a model's name, all optional. */
interface ModelFacts {
    contextWindow?: number | undefined;
    inputUsdPerMillion?: number | undefined;
    outputUsdPerMillion?: number | undefined;
}
/** What a switch would hand to the new agent (the device's harness preview). */
interface HandoffSummary {
    turns: number;
    omittedTurns?: number | undefined;
    estimatedTokens: number;
    resumesSession: boolean;
    text: string;
}
interface ModelSwitchTarget {
    agentId: string;
    model: string;
    reasoningEffort: ReasoningEffortDto | null;
}
/** Moves a thread to another agent from the composer's model picker. */
interface ComposerModelSwitching {
    currentAgentId: string;
    /** Agents ready on the device, the current one included. */
    agents: ModelPickerAgent[];
    loadModels: (agentId: string) => Promise<ModelOptionDto[]>;
    preview: (target: {
        agentId: string;
        model: string | null;
    }) => Promise<HandoffSummary>;
    /** `stop` interrupts the running turn and waits for it before switching. */
    switchTo: (target: ModelSwitchTarget & {
        stop: boolean;
    }) => Promise<void>;
    /** Forks the thread into a new one on another agent, through `turnId` or the latest turn. */
    fork?: ((target: {
        agentId: string;
        turnId: string | null;
    }) => Promise<void>) | undefined;
}
/** What the host gives the composer's model picker beyond the current models. */
interface ComposerModelPickerSource {
    facts?: ((model: ModelOptionDto) => ModelFacts | null) | undefined;
    /** Present only when this reader may change the thread's agent. */
    switching?: ComposerModelSwitching | undefined;
}
type PriceRates = {
    inputUsdPerMillion?: unknown;
    outputUsdPerMillion?: unknown;
    contextWindowTokens?: unknown;
    aliases?: unknown;
    unpriced?: unknown;
};
/** A model's facts from a pricing catalog (`GET api/config/model-pricing`), by id then name. */
declare function modelFactsFromCatalog(catalog: {
    models?: Record<string, PriceRates>;
} | null | undefined, model: Pick<ModelOptionDto, 'model' | 'displayName'>): ModelFacts | null;

/** A file the device found for the `@` list; `path` is relative to the thread's directory. */
interface ComposerFileMatch {
    path: string;
}
/** Answers with matching files, or null when this device or caller has none to offer. */
type ComposerFileSearch = (query: string, signal: AbortSignal) => Promise<ComposerFileMatch[] | null>;

interface ComposerBranch {
    /** The branch, or a short commit when the checkout is detached. */
    name: string;
    /** The checkout's folder when it is not the workspace's main one. */
    worktree?: string | null | undefined;
    /** Opens the thread's Git panel. */
    onOpen: () => void;
}

interface GraphChatLivePlan {
    turnId: string;
    explanation: string | null;
    plan: Array<{
        step: string;
        status: string;
    }>;
}

type ThreadComposerAttachmentPicker = (input: {
    kind: PromptAttachmentKindDto;
    appendAttachments: (files: FileList | null, kind?: PromptAttachmentKindDto) => boolean;
    defaultPick: () => void;
}) => void;
interface ThreadComposerProps {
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
    hookCommandTemplates?: AgentBackendHookCommandTemplateDto[] | null | undefined;
    mcpConfigFormat?: AgentBackendManagementSchemaDto['mcpConfigFormat'] | null | undefined;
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
    shellControlState?: ThreadShellControlState$1 | null;
    draftPrompt?: string | undefined;
    draftAttachments?: PromptAttachmentUpload[] | undefined;
    onPickAttachment?: ThreadComposerAttachmentPicker | undefined;
    skillsState?: SlashPanelState<ThreadSkillsDto>;
    mcpState?: SlashPanelState<ThreadMcpServersDto>;
    hooksState?: SlashPanelState<ThreadHooksDto>;
    forkTurnOptionsState?: SlashPanelState<ThreadForkTurnOptionDto[]>;
    goalState?: SlashPanelState<ThreadGoalDto | null | undefined>;
    goalHistory?: ThreadGoalDto[];
    onDraftChange?: Dispatch<SetStateAction<{
        prompt: string;
        attachments: PromptAttachmentUpload[];
    }>> | undefined;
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
    onUntrustHook?: (input: {
        key: string;
    }) => Promise<void> | void;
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
    onReadProviderConfig?: (() => Promise<ProviderHostFileDto> | ProviderHostFileDto) | undefined;
    onWriteProviderConfig?: ((content: string) => Promise<ProviderHostFileDto> | ProviderHostFileDto) | undefined;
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
    onShellControl?: (action: 'ctrl_c' | 'ctrl_d' | 'esc' | 'tab' | 'up' | 'down' | 'clear') => Promise<void> | void;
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
declare function ThreadComposer({ activeView, sendShortcut, edgeToEdgeMobile, busy, settingsBusy, compactBusy, uploadProgress, onCancelUpload, error, sendUnconfirmed, model, agentLabel, reasoningEffort, fastMode, collaborationMode, permissionMode, modelOptions, contextUsage, contextInspector, capabilities, negotiatedImageCapable, toolboxItems, hookCommandTemplates, mcpConfigFormat, followTail, threadConnected, shellAvailable, disabled, disabledPlaceholder, sendUnavailableReason, notice, requestSlot, shellControlState, draftPrompt, draftAttachments, onPickAttachment, skillsState, mcpState, hooksState, goalState, goalHistory, forkTurnOptionsState, onDraftChange, onSubmit, onInterrupt, onCompact, onOpenSkills, onOpenMcp, onOpenHooks, onOpenHarness, modelPicker, onCreateHook, onUpdateHook, onTrustHook, onUntrustHook, onOpenGoal, onPrepareGoalSubmit, onUpdateGoal, onOpenForkTurns, onForkLatest, onForkTurn, onReadProviderConfig, onWriteProviderConfig, onToggleFollow, canJumpToPreviousTurn, onJumpToPreviousTurn, canJumpToNextTurn, onJumpToNextTurn, subscriptionUsage, onUpdateSettings, onModelMenuOpen, onToggleView, onShellCopy, onShellControl, canInterrupt, pendingPrompts, onResumePendingPrompt, usageLimit, onUsageLimitResume, onSteerPendingPrompt, onCancelPendingPrompt, pendingWakes, navSlot, onSearchFiles, promptHistory, branch, onOpenSideChat, livePlan, }: ThreadComposerProps): react.JSX.Element;

interface SubscriptionUsageModel {
    id?: string | null | undefined;
    displayName?: string | null | undefined;
}

/** The model and its effort in one button that opens the composer's model picker. */
declare function ModelChip({ model, models, effort, facts, disabled, placeholder, onChange }: {
    model: string | null | undefined;
    models: ModelOptionDto[];
    effort: ReasoningEffortDto | null | undefined;
    facts?: ((model: ModelOptionDto) => ModelFacts | null) | undefined;
    disabled?: boolean;
    /** Shown while there is no model to pick (still loading, or none). */
    placeholder: string;
    onChange: (input: UpdateThreadSettingsInput) => void;
}): react.JSX.Element;
/** What the agent may do without asking, chosen before the thread exists. */
declare function PermissionChip({ value, agent, autoApproval, disabled, onChange }: {
    value: PermissionMode;
    agent: string | null | undefined;
    autoApproval?: boolean;
    disabled?: boolean;
    onChange: (mode: PermissionMode) => void;
}): react.JSX.Element;

/**
 * A touch device typing on its on-screen keyboard: Return must add a line there,
 * never send, whatever the send shortcut says (a stray tap sent half a message).
 */
declare const useTouchKeyboard: () => boolean;
/** Phone width (docs/ui-principles.md §4): the composer's windows rise from the bottom. */
declare const useIsPhone: () => boolean;
/**
 * The modal window a composer sheet is opened from (the new-thread window). A
 * modal window takes focus, touches and Esc from everything outside it, so the
 * sheet is drawn inside it, in the browser's top layer.
 */
declare const ComposerSheetWindow: react.Context<RefObject<HTMLElement | null> | null>;

interface TokenUsageCostProps {
    usage?: ThreadTurnTokenBreakdownDto | null;
    price?: Pick<ThreadTurnPriceEstimateDto, 'totalUsd' | 'inputUsd' | 'cachedInputUsd' | 'cacheWriteInputUsd' | 'outputUsd'> | null;
    readOnly?: boolean;
    costLabel?: string;
    detailsNote?: string;
    tooltipZIndex?: number;
}
declare function TokenUsageCost({ usage, price, readOnly, costLabel, detailsNote, tooltipZIndex, }: TokenUsageCostProps): react.JSX.Element;

type ReferenceMode = 'focus' | 'thread' | 'files' | 'collaboration';
interface WorkbenchPresentation {
    referenceId: string | null;
    /** Null (and legacy absence) resolves to the host device. */
    referenceDeviceId?: string | null;
    mode: ReferenceMode;
    /** What the files view opened over: a split stays beside it, a closed one stays closed. */
    filesOver?: 'thread' | 'focus' | undefined;
    ratio: number;
}
/** Whether the split shows: in its own mode, or beside a files view opened over it. */
declare function splitShown(value: WorkbenchPresentation): boolean;
declare function openFilesPatch(value: WorkbenchPresentation): Partial<WorkbenchPresentation>;
/** Back to what the files view opened over. */
declare function closeFilesPatch(value: WorkbenchPresentation): Partial<WorkbenchPresentation>;
/** Members and arrangement are independent. Pending identity never discards an explicit layout action. */
declare function useWorkbenchPresentation(scope: string | null, contextKey?: string | null): {
    value: WorkbenchPresentation;
    update: (patch: Partial<WorkbenchPresentation>) => void;
    storageFailed: boolean;
};

type WorkbenchPane = 'primary' | 'reference';
/** A phone split shows one conversation at a time; the composer switches it. */
interface WorkbenchPaneSwitch {
    pane: WorkbenchPane;
    active: WorkbenchPane;
    titles: Record<WorkbenchPane, string>;
    /** Each pane's thread status, shown beside its title. */
    marks?: Partial<Record<WorkbenchPane, string | undefined>>;
    select: (pane: WorkbenchPane) => void;
    /** A rendered switch claims its pane, so the panels need no fallback there. */
    claim: (pane: WorkbenchPane) => () => void;
}

/** Passed to bottom-panel content so its title bar can own the panel actions. */
interface WorkbenchToolPanelControls {
    maximized: boolean;
    collapsed: boolean;
    /** Phone-sized workbench: no hover, touch-sized targets, stacked splits. */
    compact: boolean;
    toggleMaximized: () => void;
    toggleCollapsed: () => void;
    close: () => void;
}

interface WorkbenchPanelsOptions {
    deviceLabel: string;
    workspaceLabel: string;
    primaryTitle: string;
    /** Receives the phone split switch, for a dock that shows the pinned conversations. */
    onPaneSwitchChange?: ((value: WorkbenchPaneSwitch | null) => void) | undefined;
    primaryStatus: string;
    primaryHarness: string;
    presentation: WorkbenchPresentation;
    onPresentationChange: (patch: Partial<WorkbenchPresentation>) => boolean | void;
    candidates: Array<{
        id: string;
        title: string;
    }>;
    referenceTitle?: string;
    /** Navigation status of each pane's thread, for the phone's pinned titles. */
    marks?: Partial<Record<WorkbenchPane, string | undefined>>;
    referenceContent?: ReactNode;
    collaborationContent?: ReactNode;
    /** A new value brings the reference pane forward where one pane shows at a
        time (a side chat just asked for, docs/side-chats.md). */
    revealReference?: number | undefined;
    /** Absent for a side chat, which stays beside its thread (docs/side-chats.md). */
    onMakePrimary?: (() => void) | undefined;
    /** A desktop tab dropped on a side of the conversation opens it there, split. */
    onSplitThread?: ((key: string, side: 'left' | 'right') => void) | undefined;
    storageFailed?: boolean;
    focusedPane?: 'primary' | 'reference';
    onFocusPane?: (pane: 'primary' | 'reference') => boolean | void;
    /** Bottom panel content (the terminal). A function receives the panel actions. */
    toolContent?: ReactNode | ((controls: WorkbenchToolPanelControls) => ReactNode);
    toolTitle?: string;
    toolsTargetLabel?: string;
    /** The file explorer provides its own single toolbar and close action. */
    inlineFilesHeader?: boolean;
    filesHeaderActions?: ReactNode;
    toolsOpen?: boolean;
    onCloseTools?: () => void;
    /** A host inspector docked at the right beside the conversation (Git,
        isolation). It takes the files drawer's place, width and resize handle;
        Files replaces it while open. Not modal: the conversation stays usable. */
    inspector?: WorkbenchInspector | null | undefined;
    /** Files open as tabs of their own. The shown one covers the conversations,
        which stay mounted under it with their scroll and drafts; `shown` names it. */
    fileView?: {
        shown: string | null;
        content: ReactNode;
    } | undefined;
    /** True while another thread is opening, so the top progress bar appears. */
    openingActive?: boolean;
}
interface WorkbenchInspector {
    /** Changing it is a new opening: focus moves into the panel. */
    id: string;
    title: string;
    /** What the content belongs to (the thread), so a switch is visible. */
    subtitle?: string | undefined;
    /** Header controls before Close, such as a view switch or refresh. */
    actions?: ReactNode;
    /** When true and `actions` is present (e.g. a view switch whose active tab
        already names the panel), omit the redundant title row so the switch and
        Close share one compact header row in DOM order. */
    compactHeader?: boolean | undefined;
    content: ReactNode;
    onClose: () => void;
}

type LoadThreadGlance = (key: string, status: string) => Promise<ThreadGlanceDto | null>;
/** What a thread's row leaves out: its branch, latest changes and model, and how
    its last answer ends. The same lines in the hover card and a phone's ⋯ menu. */
declare function ThreadGlanceDetails({ glance }: {
    glance: ThreadGlanceDto;
}): react.JSX.Element;

/** What the one search field is opened for (docs/ui-principles.md §19):
    `find` looks through the open thread, `palette` starts from recent threads and actions. */
type SearchMode = 'find' | 'palette';
/** One thing the palette can do. The host lists only what this reader may do now. */
interface WorkbenchCommand {
    id: string;
    label: string;
    icon?: ReactNode;
    /** Its binding as `formatShortcut` takes it, such as `Mod+F`. */
    shortcut?: string | undefined;
    run: () => void;
}
interface WorkbenchPalette {
    /** Shown before anything is typed, newest first. */
    recents: WorkbenchThread[];
    /** Every thread this page knows, searched by title and place. */
    threads: WorkbenchThread[];
    commands: WorkbenchCommand[];
    onNavigate: (href: string) => void;
}
/** Given to the host's search field by the workbench around it. */
declare const WorkbenchPaletteContext: react.Context<WorkbenchPalette | null>;
declare const useWorkbenchPalette: () => WorkbenchPalette | null;
/** Conversations to go back to, in the order given: roots only, each once, without
    the open one and closed ones. */
declare function recentConversations(threads: WorkbenchThread[], currentKey: string): WorkbenchThread[];
declare const matchingThreads: (threads: WorkbenchThread[], query: string) => WorkbenchThread[];
/** The id counts too, so an English word finds an action in any language. */
declare const matchingCommands: (commands: WorkbenchCommand[], query: string) => WorkbenchCommand[];
/** The app's own actions, for every page with a palette. A host leaves out the
    ones a reader may not use; the map and the theme come from the app shell. */
declare function useAppCommands({ onNewThread, onOpenSettings }: {
    onNewThread?: (() => void) | undefined;
    onOpenSettings?: (() => void) | undefined;
}): {
    first: WorkbenchCommand[];
    last: WorkbenchCommand[];
};
/** A window or sheet over `root` keeps the page's shortcuts from opening something under it. */
declare function coveredByWindow(root: Element | null | undefined): boolean;

/** A folder in the tab strip. It always takes one place; its conversations are in its menu. */
interface WorkbenchTabFolder {
    /** Never a thread's key, so both can be told apart in the strip's order. */
    key: string;
    name: string;
    /** Root thread keys of its conversations, in order. */
    tabs: string[];
}
/** How the open tabs are kept in folders, and what the strip's menus do with them. */
interface WorkbenchTabFolders {
    list: WorkbenchTabFolder[];
    /** The strip, first to last: folder keys and the root keys of tabs in no folder. */
    order: string[];
    /** With a conversation, the new folder takes its place and holds it; then `withKey`, dropped onto it. */
    onCreate: (name: string, rootKey?: string, withKey?: string) => void;
    /** Into a folder, or (null) out of the one it is in. */
    onMove: (rootKey: string, folderKey: string | null) => void;
    onRename: (folderKey: string, name: string) => void;
    /** Its conversations stay open, in its place. */
    onDissolve: (folderKey: string) => void;
}
/** What a tab's (or an open conversation's row's) menu offers about folders. */
interface TabFolderActions {
    /** The folder it is in. */
    current: string | null;
    list: {
        key: string;
        name: string;
    }[];
    moveTo: (folderKey: string) => void;
    /** Absent outside a folder. */
    moveOut?: (() => void) | undefined;
    /** Asks for a name, then makes the folder with this conversation in it. */
    create: () => void;
}
/**
 * The tab to open when `key` closes: its neighbour among the tabs kept with it
 * (the same folder, or the tabs in none), the one after it before the one
 * before; then the nearest tab in no folder, then the nearest of all. `strip`
 * lists the tabs in order, a folder's as one list.
 */
declare function tabAfterClosing(strip: readonly (string | readonly string[])[], key: string): string | null;

/** Rejects when the answer did not get through. */
type AnswerFromList = (threadKey: string, requestId: string, allow: boolean) => Promise<unknown> | void;

/** Where a right-click opened a thread's menu, and how to end it. */
interface ThreadMenuContext {
    x: number;
    y: number;
    /** Takes focus back when the menu closes from the keyboard. */
    returnFocus?: HTMLElement | undefined;
    onClose: () => void;
    /** Opened from an editor tab: closing it and its neighbours, as an editor does. */
    tab?: {
        close: () => void;
        closeOthers?: (() => void) | undefined;
        closeRight?: (() => void) | undefined;
        folders?: TabFolderActions | undefined;
    } | undefined;
}
/** What a row's ⋯ menu adds for that row: an open conversation in a phone's
    drawer is taken off the list from its menu (the row has no ✕ of its own). */
interface ThreadRowActions {
    close?: (() => void) | undefined;
    folders?: TabFolderActions | undefined;
}
/** A file open as a tab of its own, after its conversation's tab. */
interface WorkbenchFileTab {
    key: string;
    href: string;
    path: string;
    name: string;
    /** Holds edits not saved yet. */
    dirty?: boolean | undefined;
}
interface WorkbenchThread {
    key: string;
    title: string;
    subtitle: string;
    href: string;
    status: string;
    favorite: boolean;
    closedAt?: string | null;
    parentKey?: string;
    rootKey?: string;
    /** Harness id such as `codex` or `claude`; themes may show it as an avatar. */
    agent?: string;
    /** A shortcut's place in the account's own order; unordered ones follow by recency. */
    shortcutOrder?: number;
    /** The start of a prompt written here and not sent: the row and tab say so. */
    draft?: string;
    /** What it waits for the reader about, while its status is `waiting`. */
    waitingFor?: ThreadPendingRequestDto | null;
    /** Files opened from this conversation as tabs of their own (desktop). */
    files?: WorkbenchFileTab[] | undefined;
    /** In `workspaceThreads`: no conversation of its own but what is left of one
        (an agent thread whose root is gone, or a closed thread standing alone).
        Listed apart, under "Other agent threads", and not counted. */
    leftover?: boolean;
}
/** How reading `workspaceThreads` stands. */
interface WorkbenchListStatus {
    state: 'loading' | 'ready' | 'failed';
    /** The rows are a real list (this or the last visit's), so their number means something. */
    known: boolean;
    /** Why it failed. */
    message?: string;
    onRetry?: () => void;
}
interface WorkbenchNotification {
    id: string;
    title: string;
    href: string;
    occurredAt: string;
    summary?: string;
    /** The thread it is about, and for an agent thread its conversation's root:
        such notifications are listed under that conversation. */
    threadKey?: string;
    rootKey?: string;
    rootTitle?: string;
    rootHref?: string;
    /** How the turn ended: a completed one is marked like an unread thread. */
    status?: 'waiting' | 'unread' | 'failed' | 'interrupted';
    waitingFor?: ThreadPendingRequestDto | null;
    /** Not about a thread, so no thread status mark: someone joined a project one of your devices is attached to
        (`projectMember`), or an org assigned you a sandbox whose setup you finish (`sandboxSetup`). */
    kind?: 'projectMember' | 'sandboxSetup';
}
/** A plugin's thread panel in the workbench rail (it opens in the tools drawer). */
interface WorkbenchToolPanel {
    id: string;
    label: string;
    /** Compact tile label in narrow grids (phone More sheet); defaults to `label`. */
    shortLabel?: string | undefined;
    /** Extended tooltip on hover; defaults to `label`. */
    tooltip?: string | undefined;
    icon: ReactNode;
    active: boolean;
    onToggle: () => void;
    /** Needs a look. A phone's closed menu shows this on its toggle: 'waiting', 'running' or 'failed'. */
    attention?: string | undefined;
    /** What the palette lists for it, when one button holds several views. */
    commands?: WorkbenchCommand[] | undefined;
}
interface MatterWorkbenchOptions {
    /** Optional host surface additions; absent in the browser workbench. */
    sidebarHeader?: ReactNode;
    /** The sidebar's foot on a computer, in place of its note: e.g. this
        conversation's device and its monitor. */
    sidebarFooter?: ReactNode;
    sidebarLeading?: ReactNode;
    railLeading?: ReactNode;
    /** Host actions immediately above the final bottom rail control. */
    railBottomLeading?: ReactNode;
    /** Host navigation keeps this control in place when no terminal is available. */
    showTerminal?: boolean;
    panels?: WorkbenchPanelsOptions;
    statusActions?: ReactNode;
    /** Subscription usage windows (5-hour, weekly); the phone dock shows them in its status bar. */
    subscriptionUsage?: AgentSubscriptionUsageDto | null;
    subscriptionUsageModel?: SubscriptionUsageModel | null;
    emptyWorkspace?: boolean;
    /** False on host pages without a workspace; browser behavior defaults to enabled. */
    workspaceControlsEnabled?: boolean;
    navigationReady?: boolean;
    harnessSessionId?: string | null;
    harnessSessionUrl?: string | null;
    threads: WorkbenchThread[];
    workspaceThreads?: WorkbenchThread[];
    /** Without it the list stands as given, and an empty one has no section. */
    workspaceThreadsStatus?: WorkbenchListStatus;
    /** Threads that want the reader, for the running count and its sheet: running
        ones beyond `threads` (other workspaces and devices, threads never opened)
        and finished ones the reader opened before and has not read since. */
    activeThreads?: WorkbenchThread[];
    currentKey: string;
    /** Thread key currently being opened, shown with an immediate pressed/busy ring. */
    openingKey?: string | null;
    /** Shows the thin top progress bar while a thread open is in flight. */
    openingActive?: boolean;
    favorite: boolean;
    favoriteBusy?: boolean;
    error?: string | null;
    workspacePath: string;
    activeView: 'chat' | 'shell';
    terminalEnabled: boolean;
    onViewChange: (view: 'chat' | 'shell') => void;
    toolPanels?: WorkbenchToolPanel[];
    onToggleFavorite: () => void;
    onNavigate: (href: string) => void;
    /** Warm a thread's detail before it is opened (a row is pressed, or it is a
        dock swipe away), so opening it shows the conversation at once. */
    onPrefetchThread?: (href: string) => void;
    /** What a row's hover card says beyond the row (`ThreadGlance`), by thread key and
        its status now; the host keeps answers. Without it rows keep a plain tooltip. */
    loadThreadGlance?: LoadThreadGlance;
    /** Store a new shortcut order (thread keys, first to last). */
    onReorderShortcuts?: (keys: string[]) => void;
    /** Store a new order of this workspace's conversations (root thread keys,
        first to last); `workspaceThreads` should then arrive in it. Without it
        tabs and lists keep the host's order and cannot be dragged. */
    onReorderWorkspaceThreads?: ((rootKeys: string[]) => void) | undefined;
    /** The conversations the reader opened (roots with their agent
        threads, in tab order), each closable; without it tabs list this workspace. */
    openTabs?: WorkbenchThread[] | undefined;
    onCloseTab?: ((rootKey: string) => void) | undefined;
    /** The file tab being read, by key; the conversation is under it. */
    currentFile?: string | null | undefined;
    onCloseFile?: ((file: WorkbenchFileTab) => void) | undefined;
    /** Receives the strip's order: root thread keys and, with `tabFolders`, folder keys. */
    onReorderOpenTabs?: ((keys: string[]) => void) | undefined;
    /** Folders the open tabs are kept in; their keys are in `openTabs` too. */
    tabFolders?: WorkbenchTabFolders | undefined;
    /** Opens `search`: for the open thread (Mod+F), or as the palette (Mod+K, the search button). */
    onSearch: (mode?: SearchMode) => void;
    search?: ReactNode;
    searchOpen?: boolean;
    /** For the palette's actions; left out where this reader may not. */
    onNewThread?: (() => void) | undefined;
    onOpenSettings?: (() => void) | undefined;
    notifications: WorkbenchNotification[];
    unreadCount: number;
    onReadNotifications: () => void;
    /** Lets the bell allow or deny a plain command itself. */
    onAnswerRequest?: AnswerFromList | undefined;
    /** Optional site-wide inbox trigger rendered next to the notification bell. */
    inboxSlot?: ReactNode;
    /** The open thread's uncommitted changes: a figure at the end of the tabs, on
        a phone in the ⋯ sheet, leading to them. */
    changes?: FileChangesLink | undefined;
    /** A thread's menu: its ⋯ button in a row, or, with `context`, the same menu
        opened where the thread was right-clicked (a tab or a row). `row` adds the
        row's own items (Remove from open threads). */
    renderThreadMenu?: (thread: WorkbenchThread, context?: ThreadMenuContext, row?: ThreadRowActions) => ReactNode;
}
interface MatterWorkbenchProps {
    options: MatterWorkbenchOptions;
    title: string;
    homeHref?: string | undefined;
    settings: ReactNode;
    newThread: ReactNode;
    actions: ReactNode;
    threadMenu: ReactNode;
    connection: ReactNode;
    deviceMonitor?: ReactNode;
    explorer: ReactNode;
    revealExplorer: number;
    children: ReactNode;
    /** Internal frame mode used by PersistentWorkbenchNavigation. */
    navigationFrame?: boolean;
    navigationActions?: {
        showChat(): void;
        toggleExplorer(): void;
        explorerOpen: boolean;
        chatPressed: boolean;
    };
}
/** Own one rail/sidebar for routed workbenches. Pages publish their navigation
 * before paint; folding, resizing and scroll DOM belong to this retained frame. */
declare function PersistentWorkbenchNavigation({ children }: {
    children: ReactNode;
}): react.JSX.Element;
declare function MatterWorkbench({ options: o, navigationFrame, navigationActions, title, homeHref, settings, newThread, actions, threadMenu, connection, deviceMonitor, explorer, revealExplorer, children, }: MatterWorkbenchProps): react.JSX.Element;

type ThemeMode = 'system' | 'light' | 'dark';
type PhoneHand = 'right' | 'left';
type AgentBackendId = AgentBackendIdDto;
interface AppShellNavContextValue {
    homeIsDevices?: boolean;
    navOpen: boolean;
    openNav: () => void;
    toggleNav: () => void;
    closeNav: () => void;
    settingsOpen: boolean;
    openSettings: () => void;
    /** Opens settings on one section, such as `resources`. */
    /** `deviceId`: the device a device-level section is for, where the caller knows it. */
    openSettingsSection?: (sectionId: string, deviceId?: string | null) => void;
    /** The section the settings dialog opens on; the first one when unset. */
    settingsSection?: string | null;
    closeSettings: () => void;
    /** Second-level floating window for one device's settings (Relay mode). */
    deviceSettingsOpen?: boolean;
    deviceSettingsDeviceId?: string | null;
    deviceSettingsSection?: string | null;
    deviceSettingsToken?: number;
    openDeviceSettings?: (deviceId?: string | null, section?: string, options?: {
        closeParent?: () => void;
    }) => void;
    closeDeviceSettings?: () => void;
    /** Closes both the device settings window and any settings window beneath it. */
    closeAllSettings?: () => void;
    themeMode: ThemeMode;
    setThemeMode: (mode: ThemeMode) => void;
    effectiveTheme: 'light' | 'dark';
    defaultBackend: AgentBackendId;
    setDefaultBackend: (backend: AgentBackendId) => void;
    autoCollapseCompletedTurns?: boolean;
    setAutoCollapseCompletedTurns?: (enabled: boolean) => void;
    /** One-handed phone layout: status-only top bar, controls in a bottom dock. */
    phoneDock?: boolean;
    setPhoneDock?: (enabled: boolean) => void;
    /** The thumb the one-handed layout is arranged for; left mirrors it. */
    phoneHand?: PhoneHand;
    setPhoneHand?: (hand: PhoneHand) => void;
    /** Opens the map of every thread on the account's devices. */
    openThreadMap?: () => void;
    /** The map's binding where the host has one (the desktop client's `Mod+0`). */
    threadMapShortcut?: string | undefined;
    showReasoningSummaries?: boolean;
    setShowReasoningSummaries?: (enabled: boolean) => void;
    sendShortcut?: ComposerSendShortcut;
    setSendShortcut?: (shortcut: ComposerSendShortcut) => Promise<void>;
    /** Where the choice is kept: the Relay account, or (local mode) this browser. */
    sendShortcutScope?: 'account' | 'browser';
    sendShortcutLoading?: boolean;
    sendShortcutSaving?: boolean;
    sendShortcutError?: string | null;
    refreshSendShortcut?: () => Promise<void>;
}
declare const AppShellNavContext: react.Context<AppShellNavContextValue | null>;
declare function useAppShellNav(): AppShellNavContextValue | null;

interface ThreadWorkspaceLayoutProps {
    workbench?: MatterWorkbenchOptions;
    threads: ThreadDto[];
    status: AgentRuntimeStatusDto | null;
    loading?: boolean;
    error?: string | null;
    viewportConstrained?: boolean;
    layoutMode?: "desktop" | "responsive" | "mobile";
    effectiveTheme?: "light" | "dark";
    themeMode?: ThemeMode;
    onThemeModeChange?: (mode: ThemeMode) => void;
    showMobileAppMenu?: boolean;
    showMobileThreadNavToggle?: boolean;
    showMobileNewThreadShortcut?: boolean;
    hideRoomsRail?: boolean;
    /** Account menu at the wide rail footer; the settings dialog stays mounted. */
    renderRailSettings?: (openSettings: () => void) => ReactNode;
    settingsDialogOpen?: boolean;
    onSettingsDialogOpenChange?: (open: boolean) => void;
    mobileHeaderAction?: ReactNode;
    currentThreadId?: string | undefined;
    currentThreadLabel?: string | null | undefined;
    currentWorkspaceId?: string | null | undefined;
    currentWorkspaceLabel?: string | null | undefined;
    harnessLabel?: string | null | undefined;
    sessionLabel?: string | null | undefined;
    usageLabel?: string | null | undefined;
    threadActionsButton?: ReactNode;
    topbarActions?: ReactNode;
    deviceMonitor?: ReactNode;
    workspaceLabels?: Record<string, string>;
    metaContent?: ReactNode;
    settingsContent?: ReactNode;
    globalSettingsContent?: ReactNode;
    settingsSections?: SettingsSection[];
    /** Above the settings sections: what the owner adds to the window (a link to a
        device's own settings page), given the way to close the window. */
    settingsExtraContent?: ((close: () => void) => ReactNode) | undefined;
    settingsTitle?: string | undefined;
    settingsDescription?: string | undefined;
    appMenuButton?: ReactNode;
    appNavigationMenu?: ReactNode;
    workspaceReturnHref?: string;
    onWorkspaceReturn?: () => void;
    getThreadHref?: (threadId: string) => string;
    onOpenThread?: (threadId: string) => void;
    getNewThreadHref?: (workspaceId?: string | null) => string;
    newThreadHref?: string;
    newThreadLabel?: string;
    /** Host scope disables global settings and home navigation; conversation creation stays available. */
    restrictedNavigation?: boolean;
    /** Keep Settings under restrictedNavigation; the host passes only the sections its scope allows. */
    scopedSettings?: boolean;
    onNewThread?: () => void;
    onNewThreadTitle?: (title: string) => Promise<void> | void;
    renderNewThreadDialogContent?: (input: {
        close: () => void;
        closeNavigation: () => void;
        currentWorkspaceId?: string | null;
    }) => ReactNode;
    /** The host opens its own new-thread window (one for the whole app): the
        buttons call this instead of opening the layout's dialog. */
    onOpenNewThread?: (input: {
        workspaceId?: string | null;
    }) => void;
    renderThreadLink?: (input: {
        thread: ThreadDto;
        children: ReactNode;
        className: string;
        onClick: () => void;
    }) => ReactNode;
    onCloseAppNavigation?: () => void;
    onRenameThread?: ((threadId: string, title: string) => Promise<void> | void) | undefined;
    onDeleteThread?: ((thread: ThreadDto) => void) | undefined;
    workspaceContent?: ReactNode;
    workspaceTitle?: string;
    workspaceActions?: ReactNode;
    workspaceRevealRequestKey?: number;
    children: ReactNode;
}
interface ThreadCardsProps {
    threads: ThreadDto[];
    currentThreadId?: string | undefined;
    currentWorkspaceId?: string | null | undefined;
    workspaceLabels?: Record<string, string>;
    onOpenThread: (threadId: string) => void;
    getThreadHref?: ((threadId: string) => string) | undefined;
    renderThreadLink?: ThreadWorkspaceLayoutProps["renderThreadLink"] | undefined;
    onBeginRenameThread?: ((thread: ThreadDto) => void) | undefined;
    onDeleteThread?: ((thread: ThreadDto) => void) | undefined;
    scrollable?: boolean;
    maxHeightClassName?: string;
    showDeleteButton?: boolean;
    showSessionCopyButton?: boolean;
    collapsed?: boolean;
}
declare function ThreadCards({ threads, currentThreadId, currentWorkspaceId, workspaceLabels, onOpenThread, getThreadHref, renderThreadLink, onBeginRenameThread, onDeleteThread, scrollable, maxHeightClassName, showDeleteButton, showSessionCopyButton, collapsed, }: ThreadCardsProps): react.JSX.Element;
declare function ThreadWorkspaceLayout({ workbench, threads, status, loading, error, viewportConstrained, layoutMode, effectiveTheme: effectiveThemeProp, themeMode: themeModeProp, onThemeModeChange, showMobileNewThreadShortcut, hideRoomsRail, renderRailSettings, settingsDialogOpen, onSettingsDialogOpenChange, mobileHeaderAction, currentThreadId, currentThreadLabel, currentWorkspaceId, currentWorkspaceLabel, harnessLabel, sessionLabel, usageLabel, threadActionsButton, topbarActions, deviceMonitor, metaContent, settingsContent, globalSettingsContent, settingsSections, settingsExtraContent, settingsTitle, settingsDescription, restrictedNavigation, scopedSettings, workspaceLabels, workspaceReturnHref, onWorkspaceReturn, getThreadHref, onOpenThread, getNewThreadHref, newThreadHref: explicitNewThreadHref, newThreadLabel, onNewThread, onNewThreadTitle, renderNewThreadDialogContent, onOpenNewThread, renderThreadLink, onCloseAppNavigation, onRenameThread, onDeleteThread, workspaceContent, workspaceTitle, workspaceActions, workspaceRevealRequestKey, children, }: ThreadWorkspaceLayoutProps): react.JSX.Element;

/** Rejects when the answer did not get through; `gone` when there is nothing left
    to answer (answered on another device, or the turn that asked has ended). */
type RespondToRequest = (requestId: string, input: RespondThreadActionRequestInput) => Promise<'gone' | void> | void;

interface TurnGap {
    count: number;
    afterTurnId: string;
}

interface ThreadTimelineProps {
    threadId?: string | undefined;
    /** Device + thread key (`${deviceId}:${threadId}`) used to isolate persisted reading state across devices. */
    stateKey?: string | undefined;
    harnessSwitches?: ThreadHistoryItemDto[] | undefined;
    turns: ThreadTurnDto[];
    totalTurnCount?: number;
    pendingRequests?: ThreadActionRequestDto[];
    activeTurnId?: string | null;
    threadRunning?: boolean;
    backgroundAgentCount?: number;
    renderTurnNotification?: ((turnId: string) => React.ReactNode) | undefined;
    renderDeliveries?: ((turnId: string | null) => React.ReactNode) | undefined;
    backendProgress?: {
        turnId: string;
        receivedAt: string;
    } | null;
    livePlan?: {
        turnId: string;
        explanation: string | null;
        plan: Array<{
            step: string;
            status: string;
        }>;
        updatedAt?: string | null;
    } | null;
    /** The composer shows the running plan (`ThreadComposerProps.livePlan`). */
    planInComposer?: boolean;
    liveItems?: {
        turnId: string;
        items: ThreadHistoryItemDto[];
        updatedAt?: string | null;
    } | null;
    respondingRequestId?: string | null;
    onRespondToRequest?: RespondToRequest;
    liveOutput: string;
    scrollRequestKey?: number;
    /** `query` is marked in the message the search landed on. */
    /**
     * A message to open and bring into view: a search hit (its words marked) or a
     * quote's source (`onLand` gets the message, or null when only its turn showed).
     */
    searchTarget?: {
        turnId: string;
        itemId: string;
        key: number;
        query?: string;
        onLand?: (message: HTMLElement | null) => void;
    };
    /** A prompt to go to (the outline): its turn's start, or the message itself.
        Unlike `searchTarget` it opens nothing. */
    jumpTarget?: {
        turnId: string;
        itemId: string | null;
        key: number;
    };
    /** Turns not loaded between two loaded ones, by the turn after them. */
    turnGaps?: ReadonlyMap<string, TurnGap>;
    /** Each turn's place in the whole conversation, from 0; turns may be missing here. */
    turnIndex?: ReadonlyMap<string, number>;
    /** Loads turns into the gap before `turnId`, from its upper or lower end. */
    onLoadTurnGap?: (turnId: string, from: 'above' | 'below') => Promise<void>;
    /** Drawn over the conversation's left margin (the outline's ticks). */
    outlineRail?: React.ReactNode;
    previousTurnScrollRequestKey?: number;
    nextTurnScrollRequestKey?: number;
    bottomSpacer?: number;
    contentBottomSpacer?: number;
    className?: string;
    onTailVisibilityChange?: (isVisible: boolean) => void;
    onPreviousTurnAvailabilityChange?: (available: boolean) => void;
    onNextTurnAvailabilityChange?: (available: boolean) => void;
    loadingEarlier?: boolean;
    onLoadEarlier?: () => void;
    ephemeralUserNote?: string | null;
    activityNotes?: ThreadActivityNoteDto[];
    pendingSteers?: ThreadPendingSteerDto[];
    optimisticSteers?: Array<{
        id: string;
        clientRequestId: string;
        turnId: string;
        prompt: string;
        createdAt: string;
        status: 'steering' | 'accepted';
        /** Queued after the turn: shown under Queued, not in the conversation. */
        delivery?: 'steer' | 'continuation';
    }>;
    optimisticTurn?: TimelineTurn | null;
    onLoadHistoryItemDetail?: (itemId: string) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
    onLoadTurnDetail?: (turnId: string, options?: {
        tail?: number;
    }) => Promise<ThreadTurnDto> | ThreadTurnDto;
    /** True while displaying a cached thread snapshot before fresh detail lands. */
    detailRefreshing?: boolean;
    onOpenThread?: (threadId: string) => void;
    onSelectArtifact?: (input: {
        item: ThreadHistoryItemDto & {
            kind: 'artifact';
        };
        artifact: NonNullable<ThreadHistoryItemDto['artifact']>;
    }) => void;
    onSelectHistoryItemDetail?: (input: {
        item: ThreadHistoryItemDto;
        detail: ThreadHistoryItemDetailDto;
    }) => void;
    adapter?: ThreadTimelineAdapter | undefined;
    describeHandoffModel?: ((agentId: string, model: string) => string | undefined) | undefined;
    autoCollapseCompletedTurns?: boolean;
}
declare function ThreadTimelineComponent({ threadId, stateKey, turns: loadedTurns, totalTurnCount, pendingRequests, activeTurnId, threadRunning, backgroundAgentCount, renderTurnNotification, renderDeliveries, pendingSteers, livePlan, planInComposer, liveItems, backendProgress, respondingRequestId, onRespondToRequest, liveOutput, scrollRequestKey, searchTarget, jumpTarget, turnGaps, turnIndex, onLoadTurnGap, outlineRail, previousTurnScrollRequestKey, nextTurnScrollRequestKey, bottomSpacer, contentBottomSpacer, className, onTailVisibilityChange, onPreviousTurnAvailabilityChange, onNextTurnAvailabilityChange, loadingEarlier, onLoadEarlier, ephemeralUserNote, activityNotes, optimisticSteers, optimisticTurn, onLoadHistoryItemDetail, onLoadTurnDetail, detailRefreshing, onOpenThread, onSelectArtifact, onSelectHistoryItemDetail, adapter, harnessSwitches, autoCollapseCompletedTurns, describeHandoffModel, }: ThreadTimelineProps): react.JSX.Element;
declare const ThreadTimeline: react.MemoExoticComponent<typeof ThreadTimelineComponent>;

interface ThreadScrollAnchor {
    /** Enclosing timeline turn id (`data-turn-id`). */
    turnId: string;
    /** Message id (`data-message-id`) anchored in the viewport, if any. */
    messageId?: string;
    /** Log row item id (`data-log-item-id`) anchored in the viewport, if any. */
    itemId?: string;
    /**
     * Distance in CSS pixels from the anchored element's top edge to the scroll
     * container's top edge (`containerRect.top - elementRect.top`).
     * Positive when scrolled partway down into the element; negative when the
     * element starts below the viewport's top edge.
     */
    offsetPx: number;
}
interface ThreadReadingState {
    followingTail: boolean;
    scrollAnchor: ThreadScrollAnchor | null;
    /** Explicit per-turn fold choices (`true` = folded, `false` = expanded; `undefined` = automatic). */
    collapsedTurns: Record<string, boolean>;
    /** Message body "Show more" overrides keyed by `${turnId}:${messageId}` or `messageId`. */
    expandedMessages: Record<string, boolean>;
    /** Per-turn run expansion overrides (`turnId -> groupKey -> boolean`). */
    expandedGroups: Record<string, Record<string, boolean>>;
    /** Per-turn narration run opened before a message (`turnId -> messageId | null`). */
    openRunBefore: Record<string, string | null>;
    /** Per-turn sole-run open choice when unfolding a turn from its work line. */
    openSoleRun: Record<string, boolean>;
    /** Per-turn opened work stretches in folded narration (`turnId -> stretchKeys[]`). */
    openStretches: Record<string, string[]>;
    /** Per-turn changed-files disclosure state. */
    turnFilesOpen: Record<string, boolean>;
    /** Per-turn earlier-answers disclosure state. */
    turnEarlierAnswersOpen: Record<string, boolean>;
    /** Per-turn empty-turn detail disclosure state. */
    turnEmptyOpen: Record<string, boolean>;
    /** Turns where the reader requested all earlier steps ("Show N earlier steps"). */
    fullTurnRequested: string[];
    /** Reader-toggled log/tool/command/checkpoint/wake/batch rows (`key -> boolean`; `undefined` = automatic). */
    logItemChoices: Record<string, boolean>;
    /** Reader-revealed long runs ("Show all N", `runKey -> boolean`). */
    logRunRevealed: Record<string, boolean>;
    /** CoT reasoning accordion toggle (`messageId -> boolean`). */
    messageReasoningOpen: Record<string, boolean>;
    /** Peer work reply/report disclosure toggles (`key -> boolean`). */
    peerDisclosureOpen: Record<string, boolean>;
}
declare function threadReadingStateKey(threadId: string | undefined, deviceId?: string | null): string | undefined;
interface ThreadReadingStateStoreOptions {
    storage?: Storage | null;
    storageKey?: string;
    maxUnpinned?: number;
    maxTotal?: number;
    flushDelayMs?: number;
}
declare class ThreadReadingStateStore {
    private readonly entries;
    private readonly pinnedKeys;
    private readonly storageKey;
    private readonly maxUnpinned;
    private readonly maxTotal;
    private readonly flushDelayMs;
    private readonly customStorage;
    private hydrated;
    private flushTimer;
    constructor(options?: ThreadReadingStateStoreOptions);
    private getStorage;
    private hydrate;
    private prune;
    private scheduleFlush;
    peek(key: string): ThreadReadingState | undefined;
    get(key: string): ThreadReadingState | undefined;
    update(key: string, updater: (current: ThreadReadingState) => ThreadReadingState): ThreadReadingState;
    setPinnedKeys(keys: Iterable<string>): void;
    delete(key: string): void;
    flush(): void;
    clear(): void;
    keys(): string[];
    get size(): number;
}
declare const threadReadingStateStore: ThreadReadingStateStore;
declare function peekThreadReadingState(key?: string): ThreadReadingState | undefined;
declare function getThreadReadingState(key?: string): ThreadReadingState | undefined;
declare function getInitialThreadFollowTail(key?: string): boolean;
declare function updateThreadReadingState(key: string, updater: (current: ThreadReadingState) => ThreadReadingState): ThreadReadingState;
declare function setPinnedThreadReadingKeys(keys: Iterable<string>): void;
declare function flushThreadReadingState(): void;
declare function clearThreadReadingState(): void;

interface ThreadShellControlState {
    status: ShellStatusDto;
    connectionButtonDisabled: boolean;
    connectionButtonLabel: string;
    shellInputEnabled: boolean;
    isConnecting: boolean;
    isCommandRunning: boolean;
    promptLabel: string | null;
    isMobileShell: boolean;
    hasShell: boolean;
    busy: boolean;
    loading: boolean;
    error: string | null;
}

type WorkspacePathResolver = ((path: string) => Promise<boolean>) & {
    /** The last settled answer for `path`, if any, so a link can draw without waiting. */
    peek?: (path: string) => boolean | undefined;
};
/** A resolver belongs to one adapter/device/workspace; never cache across scopes. */
declare function createWorkspacePathResolver(adapter: Pick<ThreadWorkspaceAdapter, 'listTree' | 'statLinkedFile'>, identity: {
    threadId: string;
    workspaceId?: string | null;
}, workspaceRoot: string): WorkspacePathResolver;

/** The workspace whose files a terminal's output names. */
interface TerminalPaths {
    root: string;
    /** Whether a workspace-relative path exists; it bounds and caches its checks. */
    resolve: WorkspacePathResolver;
    open: (input: {
        path: string;
        line?: number;
    }) => void;
}

interface ThreadShellPanelProps {
    threadId: string;
    shellAdapter: ThreadShellAdapter;
    isVisible?: boolean;
    showHeader?: boolean;
    onBackToChat?: (() => void) | undefined;
    /** @deprecated The phone key bar replaced the floating toolbox. */
    showFloatingToolbox?: boolean;
    effectiveTheme?: 'light' | 'dark';
    /** @deprecated Split sizes are stored with the per-thread terminal layout. */
    loadSplitRatio?: (threadId: string) => number | null | undefined;
    /** @deprecated Split sizes are stored with the per-thread terminal layout. */
    saveSplitRatio?: (threadId: string, ratio: number) => void;
    onStateChange?: (state: ThreadShellControlState) => void;
    /** Files of this workspace named in the output open with a click. */
    paths?: TerminalPaths;
    /** Bottom-panel actions (collapse, maximize, hide) rendered in the title bar. */
    panelControls?: WorkbenchToolPanelControls;
    /** Device · workspace · conversation the commands run in. */
    targetLabel?: string;
    layoutStorageKey?: string;
    /**
     * Bumped when the user opens the terminal for this target: focus it and create
     * a first terminal if there is none. 0 means no request, so following another
     * chat never spawns a shell. Omit it for the legacy behaviour of creating one
     * whenever the panel becomes visible empty.
     */
    openRequest?: number;
    /** Like VS Code, hide the panel after the last terminal is killed or exits. */
    onLastTerminalClosed?: () => void;
}
interface ThreadShellPanelHandle {
    toggleConnection: () => Promise<void>;
    sendInput: (data: string) => boolean;
    sendCommand: (command: string) => boolean;
    sendControl: (action: 'ctrl_c' | 'ctrl_d' | 'esc' | 'tab' | 'up' | 'down' | 'clear') => boolean;
    copyLastCommandOutput: () => Promise<boolean>;
    terminate: () => Promise<void>;
    focus: () => void;
    refreshLayout: (options?: {
        focus?: boolean;
        syncBackendSize?: boolean;
    }) => void;
}
declare const ThreadShellPanel: react.ForwardRefExoticComponent<ThreadShellPanelProps & react.RefAttributes<ThreadShellPanelHandle>>;

/**
 * One terminal that is not part of a thread's terminal panel: the same pane,
 * socket, replay and phone key bar, without tabs, splits or "New terminal".
 * A harness sign-in window runs its login command here. `onExit` is called
 * once, when the device reports that the process ended.
 */
declare function SingleShellTerminal({ shell: initialShell, shellAdapter, effectiveTheme, onExit, }: {
    shell: ShellSessionDto;
    /** Only `connectSocket` is used. */
    shellAdapter: Pick<ThreadShellAdapter, 'connectSocket'>;
    effectiveTheme?: 'light' | 'dark';
    onExit?: () => void;
}): react.JSX.Element;

declare function ThreadGraphWorkspacePanel(props: ThreadGraphWorkspacePanelProps): react.JSX.Element;
declare const MemoizedThreadGraphWorkspacePanel: react.MemoExoticComponent<typeof ThreadGraphWorkspacePanel>;

interface ConfirmDialogProps {
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    busyLabel?: string;
    busy?: boolean;
    error?: string | null;
    onCancel: () => void;
    onConfirm: () => void | Promise<void>;
    /** A third, non-destructive way out (e.g. "Save and close"). */
    secondaryLabel?: string;
    onSecondary?: () => void | Promise<void>;
    /** The cancel button's label, "Cancel" by default. */
    cancelLabel?: string;
    /** `primary` for a confirmation that destroys nothing (docs/ui-principles.md §11). */
    tone?: 'danger' | 'primary';
    /** An action already running waits for the answer: draw it in the prompt layer (§4). */
    prompt?: boolean;
}
declare function ConfirmDialog({ open, title, description, confirmLabel, busyLabel, busy, error, onCancel, onConfirm, secondaryLabel, onSecondary, cancelLabel, tone, prompt, }: ConfirmDialogProps): react.ReactPortal | null;

/** A page opened before a deployment asks for a build chunk that no longer exists. */
declare function isStaleBuildError(error: unknown): boolean;
declare function RenderErrorFallback({ error, className }: {
    error: unknown;
    className?: string;
}): react.JSX.Element;
/** Keeps a failed part of the page from unmounting everything around it. */
declare class RenderErrorBoundary extends Component<{
    children: ReactNode;
    className?: string;
}, {
    failed: boolean;
    error: unknown;
}> {
    state: {
        failed: boolean;
        error: unknown;
    };
    static getDerivedStateFromError(error: unknown): {
        failed: boolean;
        error: unknown;
    };
    componentDidCatch(error: unknown, info: ErrorInfo): void;
    render(): string | number | bigint | boolean | Iterable<ReactNode> | Promise<string | number | bigint | boolean | react.ReactPortal | react.ReactElement<unknown, string | react.JSXElementConstructor<any>> | Iterable<ReactNode> | null | undefined> | react.JSX.Element | null | undefined;
}

type ThreadActionMode = ThreadExportFormatDto | 'share' | 'link';
type RelayThreadAccess = 'read' | 'control';
type RelayWorkspaceAccess = 'none' | 'read' | 'write';
interface ExportTurnsState {
    status: 'idle' | 'loading' | 'ready' | 'failed';
    data: ThreadExportTurnOptionsDto | null;
    error: string | null;
}
type ThreadShareScope = 'thread' | 'workspace' | 'device';
interface CreateThreadShareInput {
    scope?: ThreadShareScope;
    targetIdentifier: string;
    threadAccess: RelayThreadAccess;
    workspaceAccess: RelayWorkspaceAccess;
    label?: string | null;
    /** Workspace and device scope only: may the recipient start threads there. */
    canCreateThreads?: boolean;
    /** Sent only when the window offers it (`ownProfileOffer`): their own
        sign-ins on the device, only with control and new threads. */
    ownProfile?: boolean;
}
interface ThreadShareSummary {
    trustContent?: ReactNode;
    scope?: ThreadShareScope;
    id: string;
    targetUsername: string;
    label: string | null;
    threadAccess?: RelayThreadAccess;
    workspaceAccess?: RelayWorkspaceAccess;
    canCreateThreads?: boolean;
    /** The recipient has their own sign-ins on the device. */
    ownProfile?: boolean;
    /** The shared workspace's name, for a workspace-scope row. */
    workspaceLabel?: string | null;
    createdAt?: string | null;
}
interface ShareState {
    status: 'idle' | 'loading' | 'ready' | 'failed';
    shares: ThreadShareSummary[];
    error: string | null;
}
interface ThreadActionsDialogProps {
    appearance?: 'default' | 'matter';
    open: boolean;
    busy?: boolean;
    turnsState: ExportTurnsState;
    shareAvailable?: boolean;
    shareUnavailableMessage?: string;
    shareState?: ShareState;
    initialMode?: ThreadActionMode;
    onCancel: () => void;
    onLoadTurns: () => void | Promise<void>;
    onExport: (input: ExportThreadTranscriptInput) => void | Promise<void>;
    onCreateShare?: (input: CreateThreadShareInput) => void | Promise<void>;
    onRevokeShare?: (shareId: string) => void | Promise<void>;
    onOpenDeviceSharing?: () => void;
    deviceShareAvailable?: boolean;
    /** Offer "This workspace" between the thread and the whole device. */
    workspaceShareAvailable?: boolean;
    /** The thread's workspace, named in the scope choice. */
    workspaceLabel?: string | null;
    /** Opened for a workspace (its menu), not a thread: only workspace shares. */
    workspaceOnly?: boolean;
    linkContent?: ReactNode;
    onUpdateShare?: (id: string, input: CreateThreadShareInput) => void | Promise<void>;
    /**
     * Offer "Their own sign-ins" for a workspace or device share with control and
     * new threads (docs/device-profiles.md). Absent: not offered. Unavailable:
     * shown greyed with the reason after it (ui-principles §11).
     */
    ownProfileOffer?: OwnProfileOffer | undefined;
}
type OwnProfileOffer = {
    available: true;
} | {
    available: false;
    reason: string;
};
declare function ThreadActionsDialog({ appearance, open, busy, turnsState, shareAvailable, shareUnavailableMessage, shareState, initialMode, onCancel, onLoadTurns, onExport, onCreateShare, onRevokeShare, deviceShareAvailable, workspaceShareAvailable, workspaceLabel, workspaceOnly, linkContent, onUpdateShare, ownProfileOffer, }: ThreadActionsDialogProps): react.ReactPortal | null;
declare const ExportTranscriptDialog: typeof ThreadActionsDialog;

interface LongTextDialogProps {
    open: boolean;
    title: string;
    text: string;
    kind?: string | undefined;
    onClose: () => void;
}
/** A command's whole output or a whole diff. A modal window: focus moves in and
    stays there, Esc closes it, and focus returns to what opened it. */
declare function LongTextDialog({ open, title, text, kind, onClose, }: LongTextDialogProps): react.JSX.Element;

declare function formatShortTimestamp(value: string | null): string;
declare function formatLongTimestamp(value: string | null): string;
/** Relative time ("3 分钟前", "2 hours ago"), falling back to a compact date beyond 30 days. */
declare function formatRelativeTime(value: string | number | null | undefined, now?: number): string;
declare function threadStatusLabel(status: ThreadDto['status']): string;
declare function threadStatusClassName(status: ThreadDto['status']): "ui-status-warning" | "ui-status-danger" | "ui-status-neutral" | "ui-status-info";
declare function turnStatusLabel(status: ThreadTurnDto['status'] | 'sending'): string;
declare function historyItemAccentClassName(kind: ThreadHistoryItemDto['kind']): "ui-status-neutral" | "timeline-kind-user" | "timeline-kind-agent" | "timeline-kind-action" | "timeline-kind-command" | "timeline-kind-search" | "timeline-kind-file-read" | "timeline-kind-reasoning" | "timeline-kind-agent-tool" | "timeline-kind-skill-tool" | "timeline-kind-plan" | "timeline-kind-file" | undefined;
declare function historyItemLabel(kind: ThreadHistoryItemDto['kind']): string | undefined;

declare function hasLikelyMarkdownSyntax(text: string): boolean;

interface ThreadOpeningMeta {
    title?: string | null;
    agent?: string | null;
    agentName?: string | null;
    status?: string | null;
    deviceLabel?: string | null;
    workspaceLabel?: string | null;
    modelLabel?: string | null;
}
/**
 * Thin indeterminate progress bar shown at the top of the content area within
 * one frame of opening a thread. Under `prefers-reduced-motion: reduce`, the
 * animated bar is hidden and a static "Opening…" / "正在打开…" label is shown.
 */
declare function ThreadOpeningBar({ active, label, className, }: {
    active: boolean;
    label?: string;
    className?: string;
}): react.JSX.Element | null;
/**
 * Visible non-jumping indicator shown over cached thread content while fresh
 * detail is being fetched. Reuses the top progress sweep and inline ring from
 * `timeline-shell.css`, keeping scroll position steady and respecting
 * `prefers-reduced-motion: reduce`.
 */
declare function ThreadRefreshingBanner({ active, label, }: {
    active: boolean;
    label?: string;
}): react.JSX.Element | null;
/**
 * Non-blank loading surface for a thread whose detail has not arrived yet.
 * Shows everything already known from the thread directory (title, agent mark,
 * status, device, workspace) above a transcript skeleton in the shared
 * `product-skeleton` visual language.
 */
declare function ThreadOpeningSkeleton({ meta, label, }: {
    meta?: ThreadOpeningMeta | null;
    label?: string;
}): react.JSX.Element;

interface ThreadDetailSurfaceProps {
    threads: ThreadDto[];
    detail: ThreadDetailDto | null;
    loading: boolean;
    error: string | null;
    status?: AgentRuntimeStatusDto | null;
    capabilities?: AgentProviderCapabilitiesDto | null;
    managementSchema?: AgentBackendManagementSchemaDto | null;
    plugins?: PluginContextValue;
    adapter: ThreadDetailUiAdapter;
    metaContent?: ReactNode;
    settingsContent?: ReactNode;
    globalSettingsContent?: ReactNode;
    settingsSections?: SettingsSection[];
    settingsExtraContent?: ((close: () => void) => ReactNode) | undefined;
    settingsTitle?: string | undefined;
    settingsDescription?: string | undefined;
    renderRailSettings?: ((openSettings: () => void) => ReactNode) | undefined;
    settingsDialogOpen?: boolean;
    onSettingsDialogOpenChange?: (open: boolean) => void;
    mobileHeaderAction?: ReactNode;
    appMenuButton?: ReactNode;
    appNavigationMenu?: ReactNode;
    workspaceReturnHref?: string;
    restrictedNavigation?: boolean;
    /** See ThreadWorkspaceLayout `scopedSettings`. */
    scopedSettings?: boolean;
    onWorkspaceReturn?: () => void;
    threadActionsButton?: ReactNode;
    surfaceActions?: ReactNode;
    workbench?: MatterWorkbenchOptions;
    deviceMonitor?: ReactNode;
    floatingPanel?: ReactNode;
    workspaceContent?: ReactNode;
    workspaceTitle?: string;
    workspaceActions?: ReactNode;
    workspaceFeatures?: ThreadGraphWorkspaceFeatures;
    workspaceFocusPathRequest?: {
        path: string;
        line?: number;
        requestId: number;
    } | null;
    onNewThreadTitle?: (title: string) => Promise<void> | void;
    beforeTimelineContent?: ReactNode;
    errorContent?: ReactNode;
    workspaceMissingContent?: ReactNode;
    dialogs?: ReactNode;
    currentThreadId?: string;
    currentWorkspaceId?: string | null;
    currentWorkspaceLabel?: string | null;
    onCloseAppNavigation?: () => void;
    presentation?: "workspace" | "embedded-single-thread";
    className?: string;
    activeView?: "chat" | "shell";
    liveOutput?: string;
    timelineProps?: Partial<Omit<ThreadTimelineProps, "threadId" | "turns" | "liveOutput" | "adapter">>;
    composerProps?: Omit<ThreadComposerProps, "activeView" | "onSubmit">;
    shellComposerProps?: Omit<ThreadComposerProps, "activeView" | "onSubmit">;
    useFloatingMobileComposer?: boolean;
    floatingMobileComposerBottomOffset?: number;
    composerHostRef?: RefObject<HTMLDivElement | null>;
    shellPanelRef?: Ref<ThreadShellPanelHandle>;
    shellEffectiveTheme?: "light" | "dark";
    shellThemeMode?: ThemeMode;
    onShellThemeModeChange?: (mode: ThemeMode) => void;
    onShellStateChange?: (state: ThreadShellControlState) => void;
    shellUnavailableContent?: ReactNode;
    shellDisconnectedContent?: ReactNode;
    timelineComponent?: ComponentType<ThreadTimelineProps>;
    shellPanelComponent?: ForwardRefExoticComponent<{
        threadId: string;
        shellAdapter: NonNullable<ThreadDetailUiAdapter["shell"]>;
        isVisible?: boolean;
        showHeader?: boolean;
        showFloatingToolbox?: boolean;
        onBackToChat?: (() => void) | undefined;
        effectiveTheme?: "light" | "dark";
        onStateChange?: (state: ThreadShellControlState) => void;
    } & RefAttributes<ThreadShellPanelHandle>>;
    shellContent?: ReactNode;
    openingMeta?: ThreadOpeningMeta | null;
    loadingContent?: ReactNode;
    emptyContent?: ReactNode;
}
declare function ThreadDetailSurface({ threads, detail: rawDetail, loading, error, status, plugins: providedPlugins, adapter, metaContent, settingsContent, globalSettingsContent, settingsSections, settingsExtraContent, settingsTitle, settingsDescription, renderRailSettings, settingsDialogOpen, onSettingsDialogOpenChange, mobileHeaderAction, appMenuButton, appNavigationMenu, workspaceReturnHref, restrictedNavigation, scopedSettings, onWorkspaceReturn, threadActionsButton, surfaceActions, workbench, deviceMonitor, floatingPanel, workspaceContent, workspaceTitle, workspaceActions, workspaceFeatures, workspaceFocusPathRequest, onNewThreadTitle, beforeTimelineContent, errorContent, workspaceMissingContent, dialogs, currentThreadId, currentWorkspaceId, currentWorkspaceLabel, onCloseAppNavigation, presentation, className, activeView, liveOutput, timelineProps, composerProps, shellComposerProps, useFloatingMobileComposer, floatingMobileComposerBottomOffset, composerHostRef, shellPanelRef, shellEffectiveTheme, shellThemeMode, onShellThemeModeChange, onShellStateChange, shellUnavailableContent, shellDisconnectedContent, timelineComponent: TimelineComponent, shellPanelComponent: ShellPanelComponent, shellContent, openingMeta, loadingContent, emptyContent, }: ThreadDetailSurfaceProps): react.JSX.Element;

declare function usePlugins(): PluginContextValue;

/** A plugin's own report when it renders one, otherwise bounded JSON; raw JSON stays one click away. */
declare function PluginActionOutput({ pluginId, action, output, }: PluginActionOutputContext & {
    pluginId: string;
}): react.JSX.Element;

/**
 * Opens one plugin's settings above the host dialog. Renders nothing for plugins that
 * contribute no settings or are unavailable on this device; disabled plugins stay
 * configurable. Installed (git) plugins show their read-only status panel.
 */
declare function PluginSettingsButton({ plugin, className }: {
    plugin: Pick<PluginDto, 'id' | 'name' | 'description'>;
    className?: string;
}): react.JSX.Element | null;

/** The device-wide plugin context, even inside a conversation scope. */
declare function useDevicePlugins(): PluginContextValue;
/**
 * Gives one conversation its effective plugins: renderers, panels and actions below
 * follow its switches, while global management (switches, device settings) still
 * reaches the device. It follows `threadId` in place: when the conversation
 * changes, the previous one's answers are never shown as the new one's; until the
 * new one answers, the device's plugins stand. So a host need not remount the
 * conversation (and lose its drafts and chrome) to switch it.
 */
declare function ThreadPluginScope({ threadId, adapter, children, }: {
    threadId: string;
    /** For a conversation on another route or device; defaults to the provider's. */
    adapter?: ThreadPluginAdapter;
    children: ReactNode;
}): react.JSX.Element;

/**
 * The conversation's plugin button: one place to see which plugins work here, follow
 * or override the global switch, and edit this conversation's own settings.
 */
declare function ThreadPluginsControl({ readOnly, hiddenPluginIds, onOpenGlobalSettings, }: {
    /** View-only sessions see the effective state but cannot change it. */
    readOnly?: boolean;
    /** Plugins this person never uses here, such as the terminal for a share recipient. */
    hiddenPluginIds?: readonly string[];
    onOpenGlobalSettings?: () => void;
}): react.JSX.Element | null;

/** Right or left thumb for the one-handed phone layout, as a two-way switch. */
declare function PhoneHandChoice({ hand, onChange }: {
    hand: PhoneHand;
    onChange: (hand: PhoneHand) => void;
}): react.JSX.Element;

interface AppShellNavigationItem {
    label: string;
    href: string;
}
interface AppShellNavigationMenuProps {
    className?: string;
    currentPath?: string;
    items?: AppShellNavigationItem[];
    onNavigate?: (href: string) => void;
}
declare function AppShellMenuButton({ className }: {
    className?: string;
}): react.JSX.Element | null;
declare function AppShellNavigationMenu({ className, currentPath, items, onNavigate, }: AppShellNavigationMenuProps): react.JSX.Element | null;
interface AppShellSettingsDialogProps {
    extraContent?: ReactNode;
    importPluginInput?: (draft: string) => ImportPluginInput;
}
declare function AppShellSettingsDialog({ extraContent, importPluginInput, }?: AppShellSettingsDialogProps): react.JSX.Element | null;

type ThreadMapPrice = Pick<ThreadTurnPriceEstimateDto, 'inputUsd' | 'cachedInputUsd' | 'cacheWriteInputUsd' | 'outputUsd' | 'totalUsd'>;
/** One conversation on the map: a root thread with its agent threads folded in. */
interface ThreadMapThread {
    key: string;
    title: string;
    href: string;
    /** Theme agent key (`codex`, `claude`, …), see themeAgentKey. */
    agent?: string | undefined;
    agentName?: string | undefined;
    running: boolean;
    needsInput?: {
        kind: 'approval' | 'input';
        summary?: string;
        requestId?: string;
    };
    unread?: boolean;
    pinned?: boolean;
    shortcut?: boolean;
    /** Turns ever started, agent threads included; null when the device cannot say. */
    turns: number | null;
    /** Time turns ran inside the activity window; null when the device cannot say. */
    activeMs: number | null;
    /** Time every turn ever ran; null when the device cannot say. */
    totalMs?: number | null | undefined;
    /** The window's running time hour by hour, oldest first. */
    hourlyMs?: number[] | undefined;
    createdAt?: string | undefined;
    /** When a turn last started or finished. */
    lastActiveAt?: string | undefined;
    model?: string | undefined;
    /** Catalog display label, preferred over the model identifier in map details. */
    modelDisplayName?: string | undefined;
    /** The person's latest prompt. */
    lastPrompt?: string | undefined;
    /** The last turn failed. */
    failed?: boolean | undefined;
    /** The last turn was interrupted. */
    interrupted?: boolean | undefined;
    /** Tokens of every turn, agent threads included. */
    tokenUsage?: ThreadTurnTokenBreakdownDto | undefined;
    /** The API price of those tokens. */
    priceEstimate?: ThreadMapPrice | undefined;
    /** Some turns had no known price; the price leaves them out. */
    pricePartial?: boolean | undefined;
    /** Agent threads this one started, each on its own; shown when the tile is opened up. */
    children?: ThreadMapThread[] | undefined;
    /** Agent threads folded into this one. */
    agentThreads?: number | undefined;
    /**
     * For an agent thread on a tile of its own (it works in another workspace than
     * its conversation): the title of the thread that started it.
     */
    from?: string | undefined;
}
interface ThreadMapWorkspace {
    id: string;
    label: string;
    href?: string | undefined;
    path?: string | undefined;
    threads: ThreadMapThread[];
}
interface ThreadMapDevice {
    id: string;
    name: string;
    /** The device's workspace list. */
    href?: string | undefined;
    /**
     * `ready` once this connection read the thread list; activity may still be out
     * (turns and times are null then). `loading` and `error` keep the workspaces of
     * an earlier read, with `cachedAt`.
     */
    state: 'ready' | 'loading' | 'offline' | 'error';
    /** When the workspaces were last read, for a device not read on this connection. */
    cachedAt?: string;
    error?: string | null | undefined;
    workspaces: ThreadMapWorkspace[];
}

/** Page mode exposes all/active; week is retained for legacy dialog callers. */
type MapScope = 'active' | 'week' | 'all';
interface MapDeviceMenuItem {
    id: string;
    label: string;
    onSelect: () => void;
    disabled?: boolean;
    disabledReason?: string;
    separator?: boolean;
    tone?: 'danger';
}
interface MapDeviceExtras {
    latencyMs?: number;
    runtimeVersion?: string;
    updateAvailable?: boolean;
    runningCount?: number;
    waitingCount?: number;
    todayCostUsd?: number;
    /** Host-formatted compact CPU / memory / GPU line, not a polling request. */
    metrics?: string;
    syncing?: boolean;
    menuItems?: readonly MapDeviceMenuItem[];
}
interface ThreadMapProps {
    devices: ThreadMapDevice[];
    /** How reading the device list itself stands; without it the list counts as read. */
    listState?: 'loading' | 'ready' | 'error';
    onRetryList?: (() => void) | undefined;
    currentKey?: string | undefined;
    /** Thread key currently being opened, shown with an immediate pressed/busy ring. */
    openingKey?: string | null;
    hours?: number;
    /** Dialog heading. Page mode uses its breadcrumb in the single chrome row. */
    heading?: ReactNode;
    actions?: ReactNode;
    onOpen: (thread: ThreadMapThread) => void;
    onNavigate?: ((href: string) => void) | undefined;
    onRetry?: ((deviceId: string) => void) | undefined;
    onDismiss?: (() => void) | undefined;
    presentation?: 'dialog' | 'page';
    /** Readable phone chrome/layout on the legacy non-page renderer. */
    phone?: boolean;
    scope?: MapScope;
    onScopeChange?: (scope: MapScope) => void;
    stableLayout?: boolean;
    filterText?: string;
    onFilterChange?: (text: string) => void;
    deviceExtras?: Readonly<Record<string, MapDeviceExtras>>;
    onQuickLook?: (key: string) => void;
    /** A thread key, or `device:<id>` to reveal a device from the host's Devices page. */
    revealKey?: string | null;
    pulseKeys?: readonly string[];
}

/**
 * Every thread on every device as a zoomable treemap: devices hold workspaces,
 * workspaces hold threads. A thread's area follows its turns and its color the
 * time it ran in the last `hours`; running threads keep a lit inset ring. Tapping a device or a
 * workspace fills the map with it (what is inside shows as a preview until
 * then), tapping a thread opens it. On touch, pinching in goes up a level,
 * spreading opens the block under the fingers and dragging down dismisses.
 */
declare function ThreadMap({ devices, listState, onRetryList, currentKey, openingKey, hours, heading, actions, onOpen, onNavigate, onRetry, onDismiss, presentation, phone, scope: controlledScope, onScopeChange, stableLayout, filterText, onFilterChange, deviceExtras, onQuickLook, revealKey, pulseKeys, }: ThreadMapProps): react.JSX.Element;

/** Phones retain the zoomable tile map; desktops retain the dense page map. */
declare function ThreadMapDialog({ open, onOpenChange, themeMode, effectiveTheme, hostSurface, ...map }: Omit<ComponentProps<typeof ThreadMap>, 'heading' | 'actions'> & {
    hostSurface?: 'mobile' | 'desktop' | 'browser';
    open: boolean;
    onOpenChange: (open: boolean) => void;
    themeMode?: string | undefined;
    effectiveTheme?: 'light' | 'dark' | undefined;
}): react.JSX.Element;

interface MapRect {
    x: number;
    y: number;
    width: number;
    height: number;
}
/**
 * Squarified treemap: lays `items` out in strips inside `bounds`, each with an
 * area proportional to its weight. Items keep the given order (callers sort the
 * heaviest first); items without weight get no rectangle.
 */
declare function squarify<T>(items: readonly T[], weight: (item: T) => number, bounds: MapRect): {
    item: T;
    rect: MapRect;
}[];

/** Counts and times of the operations before a message: never a command, input,
 *  output, path or query (docs/account-key-trust.md#public-links). */
interface PublicTranscriptWork {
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
interface PublicTranscriptMessage {
    role: 'user' | 'assistant';
    text: string;
    createdAt?: string | null;
    /** `prose` snapshots: a reply the app keeps in view (substantive, or the turn's last). */
    answer?: boolean;
    /** `prose` snapshots: what ran between the previous message and this one. */
    work?: PublicTranscriptWork;
}
interface PublicTranscriptTurn {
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
interface PublicTranscriptSnapshot {
    harnessSwitches?: _pockymoe_shared.ThreadHistoryItemDto[];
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
/** What a share publishes. `prose` is for public links; without it (HTML exports)
 *  each turn keeps its prompts and last reply only. */
declare function transcriptSnapshot(title: string, turns: ThreadTurnDto[], theme: 'light' | 'dark', { prose }?: {
    prose?: boolean;
}): PublicTranscriptSnapshot;
declare function PublicTranscript({ snapshot, navigation }: {
    snapshot: PublicTranscriptSnapshot;
    navigation?: boolean;
}): react.JSX.Element;

declare function Dialog({ ...props }: ComponentProps<typeof DialogPrimitive.Root>): react.JSX.Element;
declare function DialogContent({ children, className, showCloseButton, overlayClassName, onPointerDownOutside, onFocusOutside, onInteractOutside, onEscapeKeyDown, onCloseAutoFocus, prompt, ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
    showCloseButton?: boolean;
    overlayClassName?: string;
    /**
     * A window an action already running waits for (unlock, re-verification,
     * grant review): drawn in the prompt layer above every other window, and
     * kept the newest focus trap and Esc target (docs/ui-principles.md §4).
     */
    prompt?: boolean;
}): react.JSX.Element;
declare function DialogHeader({ className, ...props }: ComponentProps<'div'>): react.JSX.Element;
declare function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>): react.JSX.Element;
declare function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>): react.JSX.Element;

type ConversationSearchScope = 'thread' | 'workspace' | 'device';
/** Where a search looks: a small menu of our own at the field's start (§3
    keyboard). The host supplies labels and permissions; it never infers access. */
declare function ConversationSearchScopePicker({ value, onChange, labels, allowGlobal, scopes: offered }: {
    value: ConversationSearchScope;
    onChange: (scope: ConversationSearchScope) => void;
    labels: {
        scope: string;
        thread: string;
        workspace: string;
        device: string;
    };
    allowGlobal: boolean;
    /** The places to offer, where they are not the usual three (a page without an open thread). */
    scopes?: ConversationSearchScope[] | undefined;
}): react.JSX.Element;
declare function ConversationSearchExcerpt({ text, query }: {
    text: string;
    query: string;
}): react.JSX.Element;

/** Count retained dirty/uncertain documents, including panels no longer visible. */
declare function getDirtyWorkspaceDocumentCount(): number;
declare function approveWorkspaceDocumentUnloadOnce(): void;
/** Capture before showing the dialog; edits arriving while it is open need new consent. */
declare function prepareWorkspaceDocumentUnloadApproval(): () => boolean;
declare function revokeWorkspaceDocumentUnloadApproval(): void;
/** Drafts are only in memory; confirm before intentional app/source navigation. */
declare function confirmWorkspaceDocumentLeave(): boolean;

type HtmlAssetReader = (path: string, signal: AbortSignal) => Promise<Blob>;
declare function GraphHtmlPreview({ content, name, path, truncated, readAsset }: {
    content: string;
    name: string;
    path: string | null;
    truncated: boolean;
    readAsset?: HtmlAssetReader;
}): react.JSX.Element;

/** One settings shell for the workbench and pages outside conversations. */
declare function SettingsDialog({ sections, themeMode, effectiveTheme, trigger, extraContent, title, description, initialId, section, onSectionChange, panelScroll, body, dialogClassName, overlayClassName, contentProps, ...rootProps }: ComponentProps<typeof Dialog> & {
    sections: SettingsSection[];
    /** The window's title; "Settings" unless the owner names what they act on ("Settings · mac"). */
    title?: string | undefined;
    /** The line under the title; what the window holds where the owner knows better. */
    description?: ReactNode | undefined;
    section?: string | undefined;
    onSectionChange?: ((id: string) => void) | undefined;
    panelScroll?: ComponentProps<typeof SettingsPanels>['scroll'];
    /** Optional content shown in place of tabs (e.g. when a device settings window has no device yet). */
    body?: ReactNode | undefined;
    dialogClassName?: string | undefined;
    overlayClassName?: string | undefined;
    themeMode?: string;
    effectiveTheme?: 'light' | 'dark';
    trigger?: ReactNode;
    extraContent?: ReactNode;
    initialId?: string;
    contentProps?: Omit<ComponentProps<typeof DialogContent>, 'children' | 'className' | 'overlayClassName'> & {
        'data-testid'?: string;
    };
}): react.JSX.Element;

/**
 * Where a phone's bottom sheet fits: on the visible part of the page. A
 * software keyboard (and, on iOS, the scroll that keeps a field in view) only
 * shrinks the visual viewport, so a sheet anchored to the page bottom ends up
 * under the keyboard, its top above the screen. The sheet's CSS reads these
 * variables on phones (docs/ui-principles.md §3 floating layers, §4 phone sheets).
 */
declare function useSheetViewport(enabled?: boolean): CSSProperties | undefined;

/** Decode a local Markdown resource once; never redirect remote URLs to the device. */
declare function localFileHref(value: string, origin?: string): string | null;
/** Workspace paths are filesystem paths, never routes relative to the Web URL. */
declare function relativeWorkspacePath(value: string, workspaceRoot: string): string | null;

/** Shiki theme whose token colors are CSS variables (`--shiki-token-*`), so a theme
 *  preset can define its syntax palette in CSS for both color modes. */
declare const CSS_VARIABLES_SYNTAX_THEME = "pockymoe-css-variables";
/** The Shiki theme for code: the theme's CSS palette when it declares
 *  `code.cssSyntaxPalette`. */
declare function syntaxThemeFor(dark: boolean, cssPalette: boolean): "pockymoe-css-variables" | "ayu-dark" | "github-light-default";
declare const grammarForLanguage: (language: string) => string | null;
/**
 * The highlighter with the grammars for `languages` loaded. Without a list it
 * loads every grammar (file previews and diffs of unknown content). A language
 * it has no grammar for is shown as plain text by the caller.
 */
declare function getGraphChatHighlighter(languages?: readonly string[]): Promise<HighlighterCore>;

declare function languageForPath(path: string): string;

interface GraphChatThreadChatPanelProps {
    detail: ThreadDetailDto | null;
    adapter: ThreadDetailUiAdapter;
    timelineAdapter: ThreadTimelineAdapter;
    TimelineComponent?: ComponentType<ThreadTimelineProps>;
    liveOutput?: string;
    beforeTimelineContent?: ReactNode;
    composerProps?: Omit<ThreadComposerProps, 'activeView' | 'onSubmit'>;
    timelineProps?: Partial<Omit<ThreadTimelineProps, 'threadId' | 'turns' | 'liveOutput' | 'adapter'>>;
    transcriptItemCount: number;
    useFloatingMobileComposer?: boolean;
    floatingDesktopComposer?: boolean;
    floatingMobileComposerBottomOffset?: number;
    composerHostRef?: RefObject<HTMLDivElement | null>;
    /** While another conversation loads: shown in the transcript's place, so the
        panel and its composer stay mounted (no flash, the draft keeps its focus). */
    timelinePending?: ReactNode;
}
declare function GraphChatThreadChatPanel({ detail, adapter, timelineAdapter, TimelineComponent, liveOutput, beforeTimelineContent, composerProps, timelineProps, transcriptItemCount, useFloatingMobileComposer, floatingDesktopComposer, floatingMobileComposerBottomOffset, composerHostRef, timelinePending, }: GraphChatThreadChatPanelProps): react.JSX.Element;

/** Capability flags a theme pack may declare in `theme.json` `features`. Unknown
 *  flags are ignored. Version 1 of the catalog; see docs/theme-packs.md. */
declare const THEME_FEATURES: readonly ["workbench.phoneDrawerTools", "composer.modelAvatar", "composer.richMenus", "composer.intentIcons", "transcript.agentByline", "explorer.shortMenuLabels", "code.cssSyntaxPalette"];
type ThemeFeature = (typeof THEME_FEATURES)[number];
declare function isThemeFeature(value: unknown): value is ThemeFeature;
/** The flags of the applied theme pack. */
declare function documentThemeFeatures(): ThemeFeature[];
/** Whether the applied theme pack declares `flag`; re-renders when the theme changes. */
declare function useThemeFeature(flag: ThemeFeature): boolean;

/** Canonical family keys that ship with built-in tiles (`styles/agent-art.css`). */
declare const THEME_AGENT_KEYS: readonly string[];
/** Keys a theme pack may declare art for: lowercase letters and digits in dash-separated words. */
declare const THEME_AGENT_KEY_PATTERN: RegExp;
/** The theme agent key for a thread's agent id, provider or harness label;
 *  undefined for nothing or the bare `acp` provider. */
declare function themeAgentKey(value: string | null | undefined): string | undefined;
/** The key for a thread: its agent id, else its provider. */
declare function threadThemeAgentKey(thread: {
    provider?: string | null;
    agentId?: string | null;
}): string | undefined;
/** Display name for an agent: the family name, else the raw id in title case.
 *  An ACP variant's key (`acp:codex`) is named as one: "ACP · Codex". */
declare function themeAgentName(raw: string, key?: string | undefined): string;
type HarnessProtocol = 'native' | 'acp';
/** The key of an agent id run over a protocol: `acp:codex` for ACP Codex, else the id. */
declare function agentKeyOf(agentId: string, protocol?: HarnessProtocol | null): string;
/** A thread's agent key: its agent id (else a legacy Codex/Claude provider) over its protocol. */
declare function threadAgentKey(thread: {
    provider?: string | null;
    agentId?: string | null;
    harnessProtocol?: HarnessProtocol | null;
}): string | null;
/** True for an ACP variant of an agent that also runs natively (`acp:codex`). */
declare function isAcpAgentKey(key: string | null | undefined): boolean;
/** The agent id behind a key: `codex` for `acp:codex`. */
declare function agentKeyBase(key: string): string;
/** The one label rule for naming an agent by its key: the agent's own name (`name`,
 *  else its family name), prefixed "ACP · " for an ACP variant. Native and ACP-only
 *  agents keep their name unchanged. */
declare function agentDisplayName(key: string, name?: string | null): string;

declare function ThreadLoadingIndicator({ inline, label }: {
    inline?: boolean;
    label?: string;
}): react.JSX.Element;

/** Account persistence is supplied by the host; this control only renders state. */
declare function TurnNotificationButton({ subscribed, busy, error, onToggle, onRetry }: {
    subscribed: boolean;
    busy?: boolean;
    error?: string | null;
    onToggle: () => void;
    onRetry: () => void;
}): react.JSX.Element;

type ImageResolver = (src: string) => string | Promise<string>;
declare const ImageRecoveryProvider: react.Provider<ImageResolver>;
/** The host reads bytes through its own transport; each mounted image owns
 * at most one resulting object URL. Returning null leaves external images alone. */
type ImageBlobReader = (src: string, signal: AbortSignal) => Promise<Blob | null>;
declare const ImageFallbackProvider: react.Provider<ImageBlobReader | undefined>;
type ImageFailureDiagnoser = (src: string) => Promise<string | null>;
declare const ImageDiagnosisProvider: react.Provider<ImageFailureDiagnoser | undefined>;

/** One clock per cadence. Offscreen readouts stop and catch up when revealed;
 * Electron's rendering gate is separate from visibility so activity stays live. */
declare function useVisibleClock(enabled: boolean, interval?: number, element?: Element | null): number;

/** A native sub-agent as its own session records it. */
interface SubagentInfo {
    id: string;
    /** The tool call that started it. */
    parentToolCallId: string | null;
    name: string | null;
    status: string;
    startedAt: string | null;
    completedAt: string | null;
    latestActivity?: string | null;
}
/** The thread's sub-agents, written by whoever reads them (the sub-agent window)
    and read by their rows in the transcript. */
interface SubagentDirectory {
    list: () => readonly SubagentInfo[];
    publish: (agents: readonly SubagentInfo[]) => void;
    /** The window that shows one of them; null while there is none. */
    setOpener: (open: ((id: string) => void) | null) => void;
    open: (id: string) => void;
    canOpen: () => boolean;
    subscribe: (listener: () => void) => () => void;
}
declare function createSubagentDirectory(): SubagentDirectory;
declare const SubagentDirectoryContext: react.Context<SubagentDirectory>;

/** Keeps status marks (styles/status-motion.css) on one clock, and pauses them
 * while the page is hidden so that they cost nothing there. It sets no timer. */
declare function installStatusMotion(): void;

/** The prompts this reader sent in the thread, oldest first. Wakes, messages of
    other agents and prompts of other people are not theirs. `selfUserId` is a
    guest's account: their own prompts carry it, the owner's carry no sender. */
declare function promptHistoryFromTurns(turns: ReadonlyArray<Pick<ThreadTurnDto, 'items'>>, selfUserId?: string | null): string[];

type PromptEditor = HTMLDivElement;
declare function serializeEditorPrompt(editor: PromptEditor): string;
declare function measureSelectionOffset(editor: PromptEditor, node: Node, offset: number): number;
declare function snapshotEditorSelection(editor: PromptEditor): {
    start: number;
    end: number;
} | null;

/**
 * A quote's optional comment: one input, remove, Cancel and Save. Enter saves
 * (Shift+Enter starts a new line); Esc cancels. The only way a comment is
 * written, in the composer's annotations and at the passage alike. A review
 * comment is `prose`: Enter starts a new line, Mod+Enter saves.
 */
declare function QuoteCommentEditor({ comment, autoFocus, prose, label, placeholder, saveLabel, secondary, onDraft, onSave, onCancel, onRemove }: {
    comment: string;
    /** Take focus on open (not on touch, where it would raise the keyboard unasked). */
    autoFocus?: boolean;
    /** Longer text that cannot be empty. */
    prose?: boolean;
    label?: string | undefined;
    placeholder?: string | undefined;
    saveLabel?: string | undefined;
    /** Another thing to do with the text, before the main button. */
    secondary?: {
        label: string;
        run: (comment: string) => void;
    } | undefined;
    /** Every change, for a host that keeps what is typed. */
    onDraft?: ((comment: string) => void) | undefined;
    onSave: (comment: string) => void;
    onCancel: () => void;
    /** Removes the quote; left out where its row already has 🗑. */
    onRemove?: (() => void) | undefined;
}): react.JSX.Element;

/** A comment on lines of a diff, under them until its prompt is sent: the same
    annotation as in the composer's list, with the same number and actions. */
declare function LineNote({ note }: {
    note: QuoteNote;
}): react.JSX.Element;
/** Where a comment on lines is written: under the last of them. */
declare function LineNoteEditor({ label, ...editor }: Omit<ComponentProps<typeof QuoteCommentEditor>, 'autoFocus' | 'onRemove'>): react.JSX.Element;

/** The list's own summary of what an open thread waits for. */
declare function pendingRequestOf(requests: readonly ThreadActionRequestDto[]): ThreadPendingRequestDto | null;

/**
 * Word-level marks in a diff: which characters of a removed line and the added
 * line that replaced it are different. Every diff the app draws (the
 * conversation's edits, a request card, the Git panel, a PR review) takes its
 * marks from here, so a changed word looks the same everywhere.
 *
 * Marks help only when the two lines are versions of one line. Lines that share
 * too little, are very long, or sit in a very large diff carry none.
 */
/** Changed characters of one line, `start` inclusive and `end` exclusive. */
interface WordRange {
    start: number;
    end: number;
}
/** What a line is: null (context, a hunk header) ends a block of changes, a
    `note` (`\\ No newline at end of file`) does not. */
type DiffLineSide = 'remove' | 'add' | 'note' | null;
/**
 * The marks of a diff, by line index. `side(line)` says what a line is and
 * `code(line)` is its text without the leading sign.
 */
declare function diffWordMarks<Line>(lines: readonly Line[], side: (line: Line) => DiffLineSide, code: (line: Line) => string): Map<number, WordRange[]>;
interface MarkedToken<Token> {
    content: string;
    marked: boolean;
    token: Token;
}
/** Highlighted tokens cut where a mark starts or ends, so each piece keeps its syntax colour. */
declare function markTokens<Token extends {
    content: string;
}>(tokens: readonly Token[], marks: readonly WordRange[] | undefined): MarkedToken<Token>[];
/** A syntax colour on a removed or added line. The highlighter's colours are
    drawn for a plain ground; on the coloured one, and more on a marked word,
    they are pulled towards the text colour so comments stay readable. */
declare function diffTokenColor(color: string | undefined, marked: boolean): string | undefined;

/**
 * How much the thread's checkout has uncommitted, leading to those changes in the
 * Git panel. Nothing at all while it is clean, is no repository or cannot be read.
 */
declare function ChangesButton({ link, tile, onOpen }: {
    link: FileChangesLink;
    /** As a tile of a phone's sheet: with its icon, the figure as the name. */
    tile?: boolean;
    onOpen?: () => void;
}): react.JSX.Element | null;

/** A changed file's letter in its colour. Decorative: the row says the change in words. */
declare function ChangeLetter({ change, letter }: {
    change: FileChange;
    letter?: string | undefined;
}): react.JSX.Element;

export { type AgentBackendId, AgentChip, AppShellMenuButton, AppShellNavContext, type AppShellNavContextValue, type AppShellNavigationItem, AppShellNavigationMenu, type AppShellNavigationMenuProps, AppShellSettingsDialog, type AppShellSettingsDialogProps, CSS_VARIABLES_SYNTAX_THEME, ChangeLetter, ChangesButton, type ComposerBranch, type ComposerFileMatch, type ComposerFileSearch, type ComposerModelPickerSource, type ComposerModelSwitching, type ComposerSendShortcut, ComposerSheetWindow, type ComposerUploadProgressState, ConfirmDialog, ConversationSearchExcerpt, type ConversationSearchScope, ConversationSearchScopePicker, CopyButton, type CreateThreadShareInput, DEFAULT_THREAD_TITLE, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, type DiffLineSide, ErrorMark, ExportTranscriptDialog, FileChange, FileChangesLink, GraphChatThreadChatPanel, GraphHtmlPreview, type HandoffSummary, type HarnessProtocol, ImageDiagnosisProvider, ImageFallbackProvider, ImageRecoveryProvider, LineNote, LineNoteEditor, type LoadThreadGlance, LongTextDialog, type MapDeviceExtras, type MapDeviceMenuItem, type MapRect, type MapScope, type MarkedToken, MatterWorkbench, type MatterWorkbenchOptions, MemoizedThreadGraphWorkspacePanel, MiddleName, ModelChip, type ModelFacts, type ModelPickerAgent, type OwnProfileOffer, PERMISSION_LABEL, PROMPT_LAYER_ATTR, PathChip, PermissionChip, type PermissionMode, PersistentWorkbenchNavigation, type PhoneHand, PhoneHandChoice, PluginActionOutput, PluginActionOutputContext, PluginContextValue, PluginSettingsButton, PromptAttachmentUpload, type PromptEditor, PublicTranscript, type PublicTranscriptSnapshot, QuoteCommentEditor, QuoteNote, type ReferenceMode, RenderErrorBoundary, RenderErrorFallback, type SearchMode, Select, type SelectOption, type SelectProps, SettingsDialog, SettingsPanels, SettingsSection, type ShortcutModifiers, SingleShellTerminal, StatusMark, type SubagentDirectory, SubagentDirectoryContext, type SubagentInfo, type SubscriptionUsageModel, THEME_AGENT_KEYS, THEME_AGENT_KEY_PATTERN, THEME_FEATURES, type TabFolderActions, type TerminalPaths, type ThemeFeature, type ThemeMode, ThreadActionsDialog, type ThreadActionsDialogProps, ThreadCards, ThreadComposer, type ThreadComposerProps, type ThreadContextInspector, ThreadDetailSurface, type ThreadDetailSurfaceProps, ThreadDetailUiAdapter, ThreadGlanceDetails, ThreadGraphWorkspaceFeatures, ThreadGraphWorkspacePanel, ThreadGraphWorkspacePanelProps, ThreadLoadingIndicator, ThreadMap, type ThreadMapDevice, ThreadMapDialog, type ThreadMapPrice, type ThreadMapProps, type ThreadMapThread, type ThreadMapWorkspace, type ThreadMenuContext, ThreadOpeningBar, type ThreadOpeningMeta, ThreadOpeningSkeleton, ThreadPluginAdapter, ThreadPluginScope, ThreadPluginsControl, type ThreadReadingState, ThreadReadingStateStore, ThreadRefreshingBanner, type ThreadRowActions, type ThreadScrollAnchor, type ThreadShareScope, type ThreadShareSummary, ThreadShellAdapter, ThreadShellControlState$1 as ThreadShellControlState, ThreadShellPanel, type ThreadShellPanelHandle, ThreadTimeline, ThreadTimelineAdapter, type ThreadTimelineProps, ThreadWorkspaceAdapter, ThreadWorkspaceLayout, TokenUsageCost, type TokenUsageCostProps, TranslationKey, TurnNotificationButton, type WordRange, type WorkbenchCommand, type WorkbenchFileTab, type WorkbenchInspector, type WorkbenchListStatus, type WorkbenchNotification, type WorkbenchPalette, WorkbenchPaletteContext, type WorkbenchPanelsOptions, type WorkbenchPresentation, type WorkbenchTabFolder, type WorkbenchTabFolders, type WorkbenchThread, type WorkbenchToolPanel, type WorkbenchToolPanelControls, agentDisplayName, agentKeyBase, agentKeyOf, agentMonogram, approveWorkspaceDocumentUnloadOnce, buildComposerAttachmentDrafts, clearThreadReadingState, closeFilesPatch, closeSecondaries, confirmAsync, confirmWorkspaceDocumentLeave, copyText, coveredByWindow, createSubagentDirectory, createWorkspacePathResolver, diffTokenColor, diffWordMarks, displayThreadTitle, documentThemeFeatures, flushThreadReadingState, formatFileSize, formatLongTimestamp, formatReasoningEffortLabel, formatRelativeTime, formatShortTimestamp, formatShortcut, getDirtyWorkspaceDocumentCount, getGraphChatHighlighter, getInitialThreadFollowTail, getThreadReadingState, grammarForLanguage, hasLikelyMarkdownSyntax, historyItemAccentClassName, historyItemLabel, inPromptLayer, installStatusMotion, isAcpAgentKey, isMacPlatform, isPromptOpen, isStaleBuildError, isThemeFeature, languageForPath, localFileHref, markTokens, matchesModKey, matchesSendModKey, matchingCommands, matchingThreads, measureSelectionOffset, modelFactsFromCatalog, navigationStatusLabel, offersAutoApproval, openFilesPatch, peekThreadReadingState, pendingRequestOf, permissionHint, permissionModeOf, prepareWorkspaceDocumentUnloadApproval, promptHistoryFromTurns, promptLayerRoot, recentConversations, relativeWorkspacePath, resolveModelSupportsImages, revokeWorkspaceDocumentUnloadApproval, serializeEditorPrompt, setHostPlatform, setPinnedThreadReadingKeys, shortModelName, snapshotEditorSelection, splitShown, squarify, syntaxThemeFor, tabAfterClosing, themeAgentKey, themeAgentName, threadAgentKey, threadReadingStateKey, threadReadingStateStore, threadStatusClassName, threadStatusLabel, threadThemeAgentKey, transcriptSnapshot, turnStatusLabel, updateThreadReadingState, useAgentArt, useAppCommands, useAppShellNav, useCopy, useDevicePlugins, useIsPhone, useLongPress, useMenuKeyboard, useModalFocus, usePlugins, useSheetViewport, useThemeFeature, useTouchKeyboard, useVisibleClock, useWorkbenchPalette, useWorkbenchPresentation };
