import * as react from 'react';
import { ReactNode, MutableRefObject } from 'react';
import * as _pockymoe_shared from '@pockymoe/shared';
import { PromptAttachmentManifestEntryDto, ThreadTurnOutlineDto, ThreadDto, UpdateThreadSettingsInput, ThreadHistoryItemDetailDto, ThreadTurnDto, ThreadShellStateDto, ShellSessionDto, UpdateShellInput, ShellEventEnvelope, PluginDto, ImportPluginInput, UpdatePluginInput, PluginRunDto, ThreadArtifactDto, ThreadDetailDto, AgentRuntimeStatusDto } from '@pockymoe/shared';
import { U as UpstreamConnectionHost, T as ThreadPluginAdapter, d as PluginSettingsSnapshot, F as FrontendPluginModule, A as ArtifactRenderContext, I as InlineCodeRenderContext, e as ThreadPanelContribution, W as WebPanelContribution, a as MessagePresentationContext, M as MessagePresentation, P as PluginActionOutputContext, f as ThreadPluginDto, h as ThreadPluginSettingsSnapshot, g as ThreadPluginSettingsInput } from './plugin-types-Bdu-3UkT.js';

/**
 * Quotes in a prompt: passages of earlier messages the person refers to. In the
 * composer each is a tile whose hidden text is `[QUOTE n]`; sent, the passages
 * go first, each in a tagged block, and the prompt keeps `[QUOTE n]` where it
 * refers to them, so order and position survive and the model cannot mistake a
 * quote for the person's own words:
 *
 *   <pockymoe-quotes>
 *   <quote id="1" from="assistant" turn="12" ref="TURN/ITEM">…</quote>
 *   </pockymoe-quotes>
 *
 *   About [QUOTE 1]: …
 *
 * The text is all there is: history read back from a harness, forks, exports and
 * another agent reading the thread see the same quotes.
 */
interface PromptQuote {
    /** The passage as it read when quoted (at most QUOTE_LIMIT characters). */
    text: string;
    from: 'assistant' | 'user';
    path?: string;
    startLine?: number;
    endLine?: number;
    /** The lines are removed ones, numbered as in the file before the change. */
    side?: 'old';
    comment?: string;
    /** The turn's number as the conversation shows it, when known. */
    turn: number | null;
    turnId: string | null;
    itemId: string | null;
}
/** A long passage keeps its start and end, joined by an ellipsis. */
declare function clipQuote(text: string): string;
/**
 * The prompt as sent: quotes numbered in the order the body refers to them (a
 * quote the body no longer refers to is dropped), then the body.
 */
declare function composeQuotedPrompt(body: string, quotes: Map<string, PromptQuote>): string;

/** What a file's uncommitted change is, as Git tells it. */
type FileChange = 'untracked' | 'added' | 'modified' | 'deleted' | 'renamed' | 'copied' | 'conflicted' | 'typeChanged' | 'changed';
/** The one letter each change has, in the Git panel, a diff's heading and the file tree. */
declare const CHANGE_LETTER: Record<FileChange, string>;
/** The uncommitted changes of the repository a thread works in. */
interface FileChanges {
    /** The checkout's folder. */
    root: string;
    /** Changed files by absolute path. */
    files: ReadonlyMap<string, FileChange>;
    /** Folders with changed files somewhere inside, by absolute path. */
    folders: ReadonlyMap<string, number>;
    additions: number;
    deletions: number;
}
/** Read by the host, once per thread, and shared by everything that shows it. */
interface FileChangesSource {
    subscribe(listener: () => void): () => void;
    /** Null when there is nothing to tell: no repository, no access, not read yet. */
    get(): FileChanges | null;
}
declare function buildFileChanges(root: string, entries: Iterable<{
    path: string;
    change: FileChange;
}>, additions?: number, deletions?: number): FileChanges;
/** A path as `FileChanges` names it: absolute, from the folder it is relative to. */
declare function changePath(path: string, root: string): string;
interface FileChangesLink {
    source: FileChangesSource;
    /** Shows the uncommitted changes, at one file when given its absolute path. */
    open(path?: string): void;
}
declare const FileChangesContext: react.Context<FileChangesSource | null>;
/** The nearest source's changes, or those of the one given. */
declare function useFileChanges(given?: FileChangesSource | null): FileChanges | null;

/** A quote waiting in the composer, as the place it was taken from shows it. */
interface QuoteNote {
    id: string;
    /** Its number in the prompt. */
    n: string;
    quote: PromptQuote;
    save: (comment: string) => void;
    remove: () => void;
}
interface QuoteNotesState {
    /** A composer is there to take quotes. */
    connected: boolean;
    notes: readonly QuoteNote[];
}
/**
 * One pane's quotes that are not sent yet, told by its composer and followed by
 * the diffs beside it: a comment on a line stays under its line until it goes.
 */
declare class QuoteNotes {
    private state;
    private listeners;
    subscribe: (listener: () => void) => () => void;
    get: () => QuoteNotesState;
    private set;
    connect(connected: boolean): void;
    publish(notes: readonly QuoteNote[]): void;
}
declare function useQuoteNotes(source: QuoteNotes | null | undefined): QuoteNotesState;
/**
 * The notes that belong under one line of a diff: they end on it, on its side,
 * and quote the words it has here. The same line number in another version of the
 * file is another line.
 */
declare function notesAtLine(notes: readonly QuoteNote[], path: string, side: 'old' | 'new', line: number, text: string): QuoteNote[];
/** Brings a place a quote points at into view and lights it up for a moment. */
declare function flashPlace(element: HTMLElement): void;

/** A quote still in the composer: its comment can be changed and it can be removed. */
interface QuoteAnnotation {
    /** Its id among the composer's quotes. */
    id?: string;
    save: (comment: string) => void;
    remove: () => void;
}
/**
 * The host's ⋯ menu of annotations: `notes` are the ones it is about, `all` every
 * one in the list when there are several, `anchor` what a window it opens hangs from;
 * `onAct` closes the list once an action was chosen.
 */
type QuoteMenu = (input: {
    notes: readonly QuoteNote[];
    all?: readonly QuoteNote[];
    anchor: HTMLElement;
    onAct?: () => void;
}) => ReactNode;
interface InsertQuoteOptions {
    /** Leave the focus where it is: more quotes follow from the same place. */
    keepFocus?: boolean;
}
/** What "Ask in side chat" receives: the selected passage and where it is. */
interface SideChatQuote {
    text: string;
    turnId: string;
    itemId: string;
    /** `TURN_ID/ITEM_ID`, as in the `ref` of a sent quote. */
    ref: string;
}
/**
 * One conversation pane's quoting: its composer takes quotes in, and anything in
 * the pane (the composer's annotations, a quote in a sent prompt) can go to where
 * a quote came from. Each pane of a split has its own scope.
 */
interface QuoteScope {
    /** The composer that takes quotes registers here; it returns the release. */
    connect: (insert: (quote: PromptQuote, options?: InsertQuoteOptions) => void) => () => void;
    /** Adds a quote to this pane's composer; false when it has none. */
    insert: (quote: PromptQuote, options?: InsertQuoteOptions) => boolean;
    /** The quotes waiting in this pane's composer. */
    notes: QuoteNotes;
    menu?: QuoteMenu | undefined;
    /**
     * Goes to the quoted passage in the conversation and marks it with its number.
     * With an annotation (a quote still in the composer) the mark offers its
     * comment. `from` is the control that asked, for focus and the fallback card.
     */
    reveal: (quote: PromptQuote, n: number | string, from: HTMLElement | null, annotation?: QuoteAnnotation) => void;
    /** When given (and no quick ask is), a selection also offers "Ask in side chat". */
    onAskInSideChat?: (quote: SideChatQuote) => void;
    /**
     * When given, a selection also offers "Ask aside": a quick side question
     * answered once from the thread's context, outside its history. It takes
     * the pill's second segment in place of the side chat.
     */
    onQuickAsk?: (quote: SideChatQuote) => void;
}
declare const QuoteScopeContext: react.Context<QuoteScope | null>;
declare function useQuoteScope(): QuoteScope | null;

interface PromptAttachmentUpload extends PromptAttachmentManifestEntryDto {
    file: File;
}
type SendPromptInput = {
    prompt: string;
    attachments?: PromptAttachmentUpload[];
    delivery?: 'steer';
};
interface ThreadShellControlState {
    status: _pockymoe_shared.ShellStatusDto;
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

/**
 * `thumbnail` asks for a small preview for inline chips. Supervisors without
 * the variant answer with the original, so callers must not rely on its size.
 */
type ThreadImageAssetVariant = 'thumbnail';
/**
 * What a page knows of another thread on its device, for naming it where it is
 * linked (a task's sender, a sub-thread's parent). `workspaceLabel` may be absent
 * while it is unknown.
 */
interface ThreadLinkInfo {
    title: string;
    workspaceId?: string | null;
    workspaceLabel?: string | null;
}
/**
 * Looks up a thread of this device: its info, `null` when it is gone or the
 * reader cannot open it, `undefined` while the page does not know yet.
 */
type DescribeThread = (threadId: string) => ThreadLinkInfo | null | undefined;
interface ThreadTimelineAdapter {
    onEditTurn?: (turnId: string) => void;
    resolveWorkspacePath?: (path: string) => Promise<boolean>;
    workspaceRootPath?: string | undefined;
    getImageAssetUrl?: (input: {
        threadId: string;
        path: string;
        variant?: ThreadImageAssetVariant;
    }) => string;
    resolveHref?: (href: string) => string;
    /** True while local file/image permissions are still loading. */
    resolveHrefPending?: boolean;
    onOpenLinkedThread?: (threadId: string) => void;
    /** An address for a thread on this device, so links to it can open in a new tab. */
    getThreadHref?: (threadId: string) => string;
    /** Names linked threads by their titles instead of short IDs. */
    describeThread?: DescribeThread;
    onOpenWorkspaceFile?: (input: {
        path: string;
        line?: number;
    }) => void;
    cancelPendingSteer?: (threadId: string, pendingSteerId: string) => Promise<void> | void;
    onLoadHistoryItemDetail?: (itemId: string) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
    onLoadTurnDetail?: (turnId: string, options?: {
        tail?: number;
    }) => Promise<ThreadTurnDto> | ThreadTurnDto;
    /** Forks a new thread keeping history through this finished turn, then opens
        it. Set only where the harness can fork at a chosen turn. */
    onForkTurn?: (turnId: string) => Promise<void>;
    /** The thread's uncommitted changes, and the way to one of them. */
    fileChanges?: FileChangesLink | undefined;
    /** Sends a failed turn's prompt again, as the composer would. */
    onRetryPrompt?: (prompt: string) => Promise<unknown> | unknown;
}
interface ShellSocketHandlers {
    onConnected?: (event: unknown) => void;
    onShellEvent?: (event: ShellEventEnvelope) => void;
}
interface ShellSocketConnection {
    socket: WebSocket;
    send(message: unknown): void;
    close?: () => void;
}
interface ThreadWorkspaceTreeNode {
    name: string;
    path: string;
    kind: 'file' | 'directory';
    size?: number;
    /** RFC 3339 times and permissions, for the explorer's Properties (newer devices). */
    modifiedAt?: string;
    createdAt?: string;
    accessedAt?: string;
    /** Unix permission bits such as "rw-r--r--". */
    mode?: string;
    readonly?: boolean;
    symlink?: boolean;
    hasChildren?: boolean;
    childrenLoaded?: boolean;
    truncated?: boolean;
    children?: ThreadWorkspaceTreeNode[];
}
interface ThreadWorkspaceFilePreview {
    path: string;
    name: string;
    content: string;
    language: string;
    size: number;
    truncated: boolean;
    nextOffset: number;
}
type ThreadWorkspaceUploadResult = {
    kind: 'file';
    file: {
        path: string;
        name: string;
        size: number;
    };
} | {
    kind: 'archive';
    archiveName: string;
    extractedCount: number;
    paths: string[];
};
interface ThreadWorkspaceAdapter {
    /** Opaque owner/device source identity; must change when either changes. */
    resourceScopeKey?: string;
    readDocument?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        signal?: AbortSignal;
    }) => Promise<WorkspaceDocumentSnapshot>;
    saveDocument?: (input: WorkspaceDocumentSaveInput & {
        threadId: string;
        workspaceId?: string | null;
    }) => Promise<WorkspaceSaveReceipt>;
    getSaveOperation?: (input: {
        threadId: string;
        workspaceId?: string | null;
        operationId: string;
    }) => Promise<WorkspaceSaveReceipt>;
    textRangeRead?: boolean;
    /** Owner-only, read-only host files explicitly opened from a thread link. */
    statLinkedFile?: (input: {
        threadId: string;
        path: string;
    }) => Promise<ThreadWorkspaceTreeNode>;
    listTree(input: {
        threadId: string;
        workspaceId?: string | null;
        path?: string | null;
    }): Promise<ThreadWorkspaceTreeNode>;
    readFile(input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        offset?: number;
        limit?: number;
    }): Promise<ThreadWorkspaceFilePreview>;
    getRawFileUrl?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
    }) => string;
    /**
     * File bytes through the authenticated (on a relay: encrypted) API. Previews
     * that the browser would otherwise navigate to, such as PDF frames, use this:
     * a frame or new tab on another origin bypasses the Web origin's transport.
     */
    readRawFile?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        signal?: AbortSignal;
    }) => Promise<Blob>;
    uploadFile?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        file: File;
    }) => Promise<ThreadWorkspaceUploadResult>;
    pickUploadFile?: (input: {
        threadId: string;
        workspaceId?: string | null;
        defaultPick: () => void;
        upload: (file: File) => Promise<void>;
    }) => Promise<void> | void;
    writeFile?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        content: string;
    }) => Promise<void> | void;
    downloadNode?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
        kind: 'file' | 'directory';
        /** Bytes received so far, and the total when the device reports it. The caller
            shows the failure too: with this, the promise rejects with the reason. */
        onProgress?: (loaded: number, total: number | null) => void;
    }) => Promise<void> | void;
    renameNode?: (input: {
        threadId: string;
        workspaceId?: string | null;
        fromPath: string;
        toPath: string;
    }) => Promise<void>;
    /** Creates an empty file exclusively; an existing path must never be overwritten. */
    createFile?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
    }) => Promise<{
        path: string;
    }>;
    deleteNode?: (input: {
        threadId: string;
        workspaceId?: string | null;
        path: string;
    }) => Promise<void>;
    listGarbage?: (input: {
        threadId: string;
        workspaceId?: string | null;
    }) => Promise<string[]>;
    emptyGarbage?: (input: {
        threadId: string;
        workspaceId?: string | null;
    }) => Promise<void> | void;
    subscribeWorkspaceChanged?: (input: {
        threadId: string;
        workspaceId?: string | null;
    }, onChanged: () => void) => (() => void) | void;
}
interface ThreadShellAdapter {
    fetchState(threadId: string): Promise<ThreadShellStateDto>;
    createShell(threadId: string, input?: {
        cols?: number;
        rows?: number;
        label?: string;
    }): Promise<ThreadShellStateDto>;
    terminateShell(shellId: string): Promise<ShellSessionDto>;
    updateShell(shellId: string, input: UpdateShellInput): Promise<ShellSessionDto>;
    connectSocket(handlers: ShellSocketHandlers): ShellSocketConnection;
}
interface ThreadDetailUiAdapter {
    editTurn?: (turnId: string) => void;
    onQuoteScope?: (scope: QuoteScope | null) => void;
    /** Offered as the pane's `QuoteScope.onAskInSideChat`: opens a side chat of this thread. */
    askInSideChat?: (quote: SideChatQuote) => void;
    /** Offered as the pane's `QuoteScope.onQuickAsk`: asks aside about the selection. */
    quickAsk?: (quote: SideChatQuote) => void;
    /**
     * Puts a turn that is not loaded (older history) into the conversation, so a
     * quote from it can be shown where it was. Without it such a quote shows its card.
     */
    revealTurn?: (turnId: string) => Promise<void> | void;
    /** The ⋯ menu of annotations not sent yet. */
    quoteMenu?: QuoteMenu;
    /** Shows the lines a file quote is about in a panel of the host; false when it cannot. */
    revealFileQuote?: (quote: PromptQuote) => boolean;
    /** Lists every turn of the open thread by its prompts, loaded or not. */
    loadTurnOutline?: () => Promise<ThreadTurnOutlineDto>;
    /** Loads the `limit` turns before `beforeTurnId` (the newest without it) into
        the conversation, each where it belongs. */
    loadTurnPage?: (page: {
        beforeTurnId?: string;
        limit: number;
    }) => Promise<void>;
    openThread(threadId: string): void;
    /** Forks at a finished turn of the open thread; see ThreadTimelineAdapter.onForkTurn. */
    forkTurn?: (turnId: string) => Promise<void>;
    /** Offers a finished turn's still uncommitted files in the host's Git panel. */
    fileChanges?: FileChangesLink;
    getThreadHref?: (threadId: string) => string;
    /**
     * Names linked threads by their titles. With it, a sub-thread (one with a
     * `parentThreadId`) shows a bar above its conversation that leads to its parent.
     */
    describeThread?: DescribeThread;
    getNewThreadHref?: (workspaceId?: string | null) => string;
    renderNewThreadDialogContent?: (input: {
        close: () => void;
        closeNavigation: () => void;
        currentWorkspaceId?: string | null;
    }) => ReactNode;
    /** See ThreadWorkspaceLayout's `onOpenNewThread`: the host's own new-thread window. */
    openNewThread?: (input: {
        workspaceId?: string | null;
    }) => void;
    renameThread?: (threadId: string, title: string) => Promise<void> | void;
    deleteThread?: (thread: ThreadDto) => Promise<void> | void;
    cancelPendingSteer?: (threadId: string, pendingSteerId: string) => Promise<void> | void;
    steerPendingPrompt?: (threadId: string, pendingSteerId: string) => Promise<void> | void;
    /** Sends a paused message on; `paused` names all of them (also for
        `cancelPendingSteer`, which then withdraws them). */
    resumePendingPrompt?: (threadId: string, pendingSteerId: string) => Promise<void> | void;
    /** Continue the task by itself once the used-up allowance is back. */
    setUsageLimitResume?: (threadId: string, resume: boolean) => Promise<void> | void;
    sendPrompt(input: SendPromptInput): Promise<boolean | void> | boolean | void;
    interrupt?: () => Promise<void> | void;
    compact?: () => Promise<void> | void;
    updateSettings?: (input: UpdateThreadSettingsInput) => Promise<void> | void;
    loadHistoryItemDetail?: (itemId: string) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
    loadTurnDetail?: (turnId: string, options?: {
        tail?: number;
    }) => Promise<ThreadTurnDto> | ThreadTurnDto;
    getImageAssetUrl?: (path: string, variant?: ThreadImageAssetVariant) => string;
    openWorkspaceFile?: (input: {
        path: string;
        line?: number;
    }) => void;
    workspace?: ThreadWorkspaceAdapter | null;
    /** True while workspace/linked-file permissions are still loading, so local images wait instead of requesting raw paths. */
    workspacePending?: boolean;
    shell?: ThreadShellAdapter | null;
}
/** Safe small-file editing is an explicit capability, never a legacy PUT option. */
interface WorkspaceDocumentSnapshot {
    path: string;
    name: string;
    language: string;
    workspaceRevision: string;
    fileIdentity: string;
    contentHash: string | null;
    content: string | null;
    size: number;
    encoding: string;
    bom: boolean;
    eol: string;
    readOnlyReason: string | null;
    truncated: boolean;
}
interface WorkspaceDocumentSaveInput {
    path: string;
    workspaceRevision: string;
    fileIdentity: string;
    expectedHash: string;
    content: string;
    draftRevision: number;
    operationId: string;
    operationCreatedAt: number;
}
interface WorkspaceSaveReceipt {
    status: 'pending' | 'saved' | 'conflict' | 'failedBeforeWrite' | 'uncertain';
    operationId: string;
    draftRevision: number;
    path: string;
    contentHash?: string;
    fileIdentity?: string;
    size?: number;
    workspaceRevision?: string;
    encoding?: string;
    bom?: boolean;
    eol?: string;
    snapshot?: WorkspaceDocumentSnapshot;
    code?: string;
    message?: string;
}

type SettingsSection = {
    id: string;
    label: string;
    description?: string;
    /** Where the tab's settings are kept: this browser, the account, one device (UI §15).
     * Tabs of one group stand together; a window with a single group draws no heading. */
    group?: SettingsGroup;
    content: ReactNode;
};
type SettingsGroup = {
    id: string;
    label: ReactNode;
    title?: string;
};
declare function SettingsPanels({ sections, initialId, selected: selectedId, onSelect, scroll }: {
    sections: SettingsSection[];
    initialId?: string;
    /** Held by the owner when the panels may remount while open. */
    selected?: string | undefined;
    onSelect?: ((id: string) => void) | undefined;
    /** The panel's scroll offset, kept by the owner across such a remount. */
    scroll?: MutableRefObject<number> | undefined;
}): react.JSX.Element | null;

interface PluginProviderAdapter {
    connections?: UpstreamConnectionHost;
    /** Per-conversation plugin switches and settings, when the device supports them. */
    threads?: ThreadPluginAdapter;
    loadPluginSettings?: (pluginId: string) => Promise<PluginSettingsSnapshot>;
    savePluginSettings?: (pluginId: string, settings: PluginSettingsSnapshot) => Promise<PluginSettingsSnapshot>;
    fetchPlugins?: () => Promise<PluginDto[]> | PluginDto[];
    importPlugin?: (input: ImportPluginInput) => Promise<PluginDto> | PluginDto;
    updatePlugin?: (pluginId: string, input: UpdatePluginInput) => Promise<PluginDto> | PluginDto;
    deletePlugin?: (pluginId: string) => Promise<PluginDto> | PluginDto;
    /** Installed plugins: run a device-scope action (the settings panel calls `status`). */
    runPluginAction?: (pluginId: string, action: string, input?: unknown) => Promise<{
        output: unknown;
    }>;
    fetchPluginRuns?: (pluginId: string) => Promise<PluginRunDto[]>;
}
declare function PluginProvider({ adapter, builtinPlugins, initialPlugins, scope, children, }: {
    adapter?: PluginProviderAdapter;
    builtinPlugins?: FrontendPluginModule[];
    /** Previously cached device plugins so remounting a panel renders them at once. */
    initialPlugins?: PluginDto[] | undefined;
    /**
     * Whose plugins these are (a device). Moving to another scope swaps the plugin
     * state in place, from what that scope last answered, instead of remounting
     * the app under the provider (which blanked the page between devices).
     */
    scope?: string | null;
    children: ReactNode;
}): react.JSX.Element;

interface PluginContextValue {
    plugins: PluginDto[];
    loading: boolean;
    error: string | null;
    refresh: () => Promise<void>;
    importPluginManifest: (input: ImportPluginInput) => Promise<void>;
    setPluginEnabled: (pluginId: string, enabled: boolean) => Promise<void>;
    /** Whether conversations that follow the device have the plugin on. */
    setPluginDefaultEnabled: (pluginId: string, enabled: boolean) => Promise<void>;
    uninstallPlugin: (pluginId: string) => Promise<void>;
    renderArtifact: (context: ArtifactRenderContext) => ReactNode | null;
    renderInlineCode: (context: InlineCodeRenderContext) => ReactNode | null;
    hasRendererForArtifact: (artifact: ThreadArtifactDto) => boolean;
    getThreadPanels: () => ThreadPanelContribution[];
    /** Web panels of the plugins enabled in this scope (in a conversation: there). */
    getWebPanels: () => WebPanelContribution[];
    /** Sections are ids `plugin:<pluginId>:<sectionId>`; pass a plugin id for one plugin's sections. */
    getSettingsSections: (pluginId?: string) => SettingsSection[];
    presentMessage: (context: MessagePresentationContext) => MessagePresentation | null;
    renderActionOutput: (pluginId: string, context: PluginActionOutputContext) => ReactNode | null;
    /** The plugin modules this host ships. */
    modules?: FrontendPluginModule[];
    adapter?: PluginProviderAdapter;
    /** Changes whenever device-wide plugin settings are saved. */
    settingsVersion?: number;
    /** Whether `plugins` reflects the device's answer rather than module defaults. */
    devicePluginsKnown?: boolean;
    /** Inside a conversation scope: the device-wide context, for global management. */
    device?: PluginContextValue;
    /** Inside a conversation scope: its switches and settings. */
    thread?: ThreadPluginScopeState;
}
type ThreadPluginScopeStatus = 'loading' | 'ready' | 'unsupported' | 'forbidden' | 'error';
interface ThreadPluginScopeState {
    threadId: string;
    status: ThreadPluginScopeStatus;
    plugins: ThreadPluginDto[];
    error: string | null;
    /** Per plugin: the last failed change, kept until the next attempt. */
    pluginErrors: Record<string, {
        message: string;
        conflict: boolean;
    }>;
    pending: Record<string, boolean>;
    reload: () => Promise<void>;
    setEnabledOverride: (pluginId: string, enabled: boolean | null) => Promise<void>;
    resetSettings: (pluginId: string) => Promise<void>;
    loadSettings: (pluginId: string) => Promise<ThreadPluginSettingsSnapshot>;
    saveSettings: (pluginId: string, input: ThreadPluginSettingsInput) => Promise<ThreadPluginSettingsSnapshot>;
}
type PluginCapabilities = Pick<PluginContextValue, 'renderArtifact' | 'renderInlineCode' | 'hasRendererForArtifact' | 'getThreadPanels' | 'getWebPanels' | 'presentMessage' | 'renderActionOutput'>;
/**
 * Renderers and panels for the plugins enabled in a scope. Stored results (such as a
 * polished reply) are presented by any shipped module, so turning a plugin off stops
 * new work without hiding what it already produced.
 */
declare function pluginCapabilities(modules: FrontendPluginModule[], plugins: PluginDto[]): PluginCapabilities;
declare function mergePluginState(modules: FrontendPluginModule[], reported: PluginDto[]): PluginDto[];
declare function createDefaultPluginContextValue(modules?: FrontendPluginModule[]): PluginContextValue;
declare const PluginContext: react.Context<PluginContextValue>;

interface ThreadGraphWorkspacePanelProps {
    detail: ThreadDetailDto;
    status: AgentRuntimeStatusDto | null;
    plugins: PluginContextValue;
    workspaceAdapter?: ThreadWorkspaceAdapter | null;
    metaContent?: ReactNode;
    settingsContent?: ReactNode;
    activeView?: 'chat' | 'shell';
    features?: ThreadGraphWorkspaceFeatures;
    focusPathRequest?: {
        path: string;
        line?: number;
        requestId: number;
        refresh?: boolean;
        source?: boolean;
    } | null;
    /** The workspace-relative path of the file being read, or null. */
    onActiveFileChange?: (relativePath: string | null) => void;
    renderPreview?: ((content: ReactNode, path: string | null, html?: {
        source: string;
        edit?: (text: string) => void;
    }) => ReactNode) | undefined;
    /** The tree's menu opens a file as a tab beside the thread's own. */
    onOpenInTab?: ((path: string) => void) | undefined;
    /** A file or folder was renamed (its new path) or deleted (null) from the tree. */
    onFileMoved?: ((from: string, to: string | null) => void) | undefined;
    fileTab?: WorkspaceFileTabView | undefined;
}
/** One file in a tab of its own (docs/ui-principles.md §4): its viewer without
    the tree or a strip of files. */
interface WorkspaceFileTabView {
    /** A link in the document opens as a tab of its own too. */
    onOpenFile: (path: string) => void;
    onDirtyChange: (dirty: boolean) => void;
    /** The tab's × was pressed: closes at once, or asks about the draft first. */
    closing: boolean;
    onClose: () => void;
    onKeep: () => void;
}
type WorkspaceTab = 'workspace' | 'tools' | 'guide' | 'graph' | 'extensions';
interface ThreadGraphWorkspaceFeatures {
    workspace?: boolean;
    toolUsage?: boolean;
    guide?: boolean;
    threadGraph?: boolean;
    extensions?: boolean;
    defaultTab?: WorkspaceTab;
}
declare function ThreadGraphWorkspacePanel({ detail, status, plugins, workspaceAdapter, metaContent, settingsContent, activeView, features: featureConfig, focusPathRequest, onActiveFileChange, renderPreview, onOpenInTab, onFileMoved, fileTab, }: ThreadGraphWorkspacePanelProps): react.JSX.Element | null;
declare const MemoizedThreadGraphWorkspacePanel: react.MemoExoticComponent<typeof ThreadGraphWorkspacePanel>;

export { ThreadGraphWorkspacePanel as $, type ThreadImageAssetVariant as A, type ThreadLinkInfo as B, CHANGE_LETTER as C, type DescribeThread as D, type WorkspaceDocumentSnapshot as E, type FileChangesLink as F, type WorkspaceSaveReceipt as G, type WorkspaceTab as H, type InsertQuoteOptions as I, buildFileChanges as J, changePath as K, clipQuote as L, composeQuotedPrompt as M, createDefaultPluginContextValue as N, flashPlace as O, type PromptAttachmentUpload as P, type QuoteNote as Q, mergePluginState as R, type SettingsSection as S, type ThreadShellControlState as T, notesAtLine as U, pluginCapabilities as V, type WorkspaceDocumentSaveInput as W, useFileChanges as X, useQuoteNotes as Y, useQuoteScope as Z, MemoizedThreadGraphWorkspacePanel as _, type ThreadTimelineAdapter as a, type ThreadWorkspaceAdapter as b, type ThreadShellAdapter as c, type ThreadGraphWorkspacePanelProps as d, type PluginContextValue as e, type ThreadDetailUiAdapter as f, type ThreadGraphWorkspaceFeatures as g, SettingsPanels as h, type FileChange as i, type FileChanges as j, FileChangesContext as k, type FileChangesSource as l, PluginContext as m, PluginProvider as n, type PluginProviderAdapter as o, type PromptQuote as p, type QuoteAnnotation as q, type QuoteMenu as r, QuoteNotes as s, type QuoteScope as t, QuoteScopeContext as u, type SendPromptInput as v, type SettingsGroup as w, type ShellSocketConnection as x, type ShellSocketHandlers as y, type SideChatQuote as z };
