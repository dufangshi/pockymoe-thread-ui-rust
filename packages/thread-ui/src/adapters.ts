import type { PromptQuote } from './components/composer/promptQuotes';
import type { FileChangesLink } from './components/changes/fileChanges';
import type { QuoteMenu, QuoteScope, SideChatQuote } from './components/quotes/QuoteScope';
import type {
  ShellEventEnvelope,
  ShellSessionDto,
  ThreadDto,
  ThreadHistoryItemDetailDto,
  ThreadShellStateDto,
  ThreadTurnDto,
  ThreadTurnOutlineDto,
  UpdateShellInput,
  UpdateThreadSettingsInput,
} from '@pockymoe/shared';
import type { ReactNode } from 'react';
import type { SendPromptInput } from './types';

/**
 * `thumbnail` asks for a small preview for inline chips. Supervisors without
 * the variant answer with the original, so callers must not rely on its size.
 */
export type ThreadImageAssetVariant = 'thumbnail';

/**
 * What a page knows of another thread on its device, for naming it where it is
 * linked (a task's sender, a sub-thread's parent). `workspaceLabel` may be absent
 * while it is unknown.
 */
export interface ThreadLinkInfo {
  title: string;
  workspaceId?: string | null;
  workspaceLabel?: string | null;
}
/**
 * Looks up a thread of this device: its info, `null` when it is gone or the
 * reader cannot open it, `undefined` while the page does not know yet.
 */
export type DescribeThread = (threadId: string) => ThreadLinkInfo | null | undefined;

export interface ThreadTimelineAdapter {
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
  onOpenWorkspaceFile?: (input: { path: string; line?: number }) => void;
  cancelPendingSteer?: (
    threadId: string,
    pendingSteerId: string,
  ) => Promise<void> | void;
  onLoadHistoryItemDetail?: (
    itemId: string,
  ) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
  onLoadTurnDetail?: (
    turnId: string,
    options?: { tail?: number },
  ) => Promise<ThreadTurnDto> | ThreadTurnDto;
  /** Forks a new thread keeping history through this finished turn, then opens
      it. Set only where the harness can fork at a chosen turn. */
  onForkTurn?: (turnId: string) => Promise<void>;
  /** The thread's uncommitted changes, and the way to one of them. */
  fileChanges?: FileChangesLink | undefined;
  /** Sends a failed turn's prompt again, as the composer would. */
  onRetryPrompt?: (prompt: string) => Promise<unknown> | unknown;
}

export interface ShellSocketHandlers {
  onConnected?: (event: unknown) => void;
  onShellEvent?: (event: ShellEventEnvelope) => void;
}

export interface ShellSocketConnection {
  socket: WebSocket;
  send(message: unknown): void;
  close?: () => void;
}

export interface ThreadWorkspaceTreeNode {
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

export interface ThreadWorkspaceFilePreview {
  path: string;
  name: string;
  content: string;
  language: string;
  size: number;
  truncated: boolean;
  nextOffset: number;
}

export type ThreadWorkspaceUploadResult =
  | {
      kind: 'file';
      file: {
        path: string;
        name: string;
        size: number;
      };
    }
  | {
      kind: 'archive';
      archiveName: string;
      extractedCount: number;
      paths: string[];
    };

export interface ThreadWorkspaceAdapter {
  /** Opaque owner/device source identity; must change when either changes. */
  resourceScopeKey?: string;
  readDocument?: (input: { threadId: string; workspaceId?: string | null; path: string; signal?: AbortSignal }) => Promise<WorkspaceDocumentSnapshot>;
  saveDocument?: (input: WorkspaceDocumentSaveInput & { threadId: string; workspaceId?: string | null }) => Promise<WorkspaceSaveReceipt>;
  getSaveOperation?: (input: { threadId: string; workspaceId?: string | null; operationId: string }) => Promise<WorkspaceSaveReceipt>;
  textRangeRead?: boolean;
  /** Owner-only, read-only host files explicitly opened from a thread link. */
  statLinkedFile?: (input: { threadId: string; path: string }) => Promise<ThreadWorkspaceTreeNode>;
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
  renameNode?: (input: { threadId: string; workspaceId?: string | null; fromPath: string; toPath: string }) => Promise<void>;
  /** Creates an empty file exclusively; an existing path must never be overwritten. */
  createFile?: (input: { threadId: string; workspaceId?: string | null; path: string }) => Promise<{ path: string }>;
  deleteNode?: (input: { threadId: string; workspaceId?: string | null; path: string }) => Promise<void>;
  listGarbage?: (input: {
    threadId: string;
    workspaceId?: string | null;
  }) => Promise<string[]>;
  emptyGarbage?: (input: {
    threadId: string;
    workspaceId?: string | null;
  }) => Promise<void> | void;
  subscribeWorkspaceChanged?: (
    input: {
      threadId: string;
      workspaceId?: string | null;
    },
    onChanged: () => void,
  ) => (() => void) | void;
}

export interface ThreadShellAdapter {
  fetchState(threadId: string): Promise<ThreadShellStateDto>;
  createShell(
    threadId: string,
    input?: { cols?: number; rows?: number; label?: string },
  ): Promise<ThreadShellStateDto>;
  terminateShell(shellId: string): Promise<ShellSessionDto>;
  updateShell(
    shellId: string,
    input: UpdateShellInput,
  ): Promise<ShellSessionDto>;
  connectSocket(handlers: ShellSocketHandlers): ShellSocketConnection;
}

export interface ThreadDetailUiAdapter {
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
  loadTurnPage?: (page: { beforeTurnId?: string; limit: number }) => Promise<void>;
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
  openNewThread?: (input: { workspaceId?: string | null }) => void;
  renameThread?: (threadId: string, title: string) => Promise<void> | void;
  deleteThread?: (thread: ThreadDto) => Promise<void> | void;
  cancelPendingSteer?: (
    threadId: string,
    pendingSteerId: string,
  ) => Promise<void> | void;
  steerPendingPrompt?: (
    threadId: string,
    pendingSteerId: string,
  ) => Promise<void> | void;
  /** Sends a paused message on; `paused` names all of them (also for
      `cancelPendingSteer`, which then withdraws them). */
  resumePendingPrompt?: (
    threadId: string,
    pendingSteerId: string,
  ) => Promise<void> | void;
  /** Continue the task by itself once the used-up allowance is back. */
  setUsageLimitResume?: (threadId: string, resume: boolean) => Promise<void> | void;
  sendPrompt(input: SendPromptInput): Promise<boolean | void> | boolean | void;
  interrupt?: () => Promise<void> | void;
  compact?: () => Promise<void> | void;
  updateSettings?: (input: UpdateThreadSettingsInput) => Promise<void> | void;
  loadHistoryItemDetail?: (
    itemId: string,
  ) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
  loadTurnDetail?: (
    turnId: string,
    options?: { tail?: number },
  ) => Promise<ThreadTurnDto> | ThreadTurnDto;
  getImageAssetUrl?: (path: string, variant?: ThreadImageAssetVariant) => string;
  openWorkspaceFile?: (input: { path: string; line?: number }) => void;
  workspace?: ThreadWorkspaceAdapter | null;
  /** True while workspace/linked-file permissions are still loading, so local images wait instead of requesting raw paths. */
  workspacePending?: boolean;
  shell?: ThreadShellAdapter | null;
}

/** Safe small-file editing is an explicit capability, never a legacy PUT option. */
export interface WorkspaceDocumentSnapshot {
  path: string; name: string; language: string; workspaceRevision: string;
  fileIdentity: string; contentHash: string | null; content: string | null;
  size: number; encoding: string; bom: boolean; eol: string;
  readOnlyReason: string | null; truncated: boolean;
}
export interface WorkspaceDocumentSaveInput {
  path: string; workspaceRevision: string; fileIdentity: string;
  expectedHash: string; content: string; draftRevision: number; operationId: string; operationCreatedAt: number;
}
export interface WorkspaceSaveReceipt {
  status: 'pending' | 'saved' | 'conflict' | 'failedBeforeWrite' | 'uncertain';
  operationId: string; draftRevision: number; path: string;
  contentHash?: string; fileIdentity?: string; size?: number;
  workspaceRevision?: string; encoding?: string; bom?: boolean; eol?: string;
  snapshot?: WorkspaceDocumentSnapshot; code?: string; message?: string;
}
