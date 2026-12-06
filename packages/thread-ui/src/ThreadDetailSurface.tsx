import { createWorkspacePathResolver } from './components/workspacePathLinks';
import { displayThreadTitle } from './components/threadTitle';
import { ThreadOpeningSkeleton, type ThreadOpeningMeta } from './components/ThreadOpeningIndicator';
import { ErrorMark } from './components/copy/ErrorMark';
import { translate, useI18n } from './i18n';
import {
  useMemo,
  useRef,
  type ComponentType,
  type ForwardRefExoticComponent,
  type Ref,
  type RefAttributes,
  type RefObject,
  type ReactNode,
} from "react";

import type {
  AgentBackendManagementSchemaDto,
  AgentProviderCapabilitiesDto,
  AgentRuntimeStatusDto,
  ThreadDetailDto,
  ThreadHistoryItemDto,
  ThreadDto,
} from "@pockymoe/shared";
import type { ThreadDetailUiAdapter, ThreadImageAssetVariant, ThreadWorkspaceAdapter } from "./adapters";
import type { ThemeMode } from "./app-shell/AppShellNavContext";
import {
  createDefaultPluginContextValue,
  PluginContext,
  type PluginContextValue,
} from "./plugins/plugin-context";
import { usePlugins } from "./plugins/usePlugins";
import { ThreadWorkspaceLayout } from "./components/ThreadWorkspaceLayout";
import type { MatterWorkbenchOptions } from './components/MatterWorkbench';
import {
  ThreadTimeline,
  type ThreadTimelineProps,
} from "./components/ThreadTimeline";
import {
  type ThreadComposerProps,
} from "./components/ThreadComposer";
import {
  ThreadShellPanel,
  type ThreadShellControlState,
  type ThreadShellPanelHandle,
} from "./components/ThreadShellPanel";
import {
  ThreadGraphWorkspacePanel,
  type ThreadGraphWorkspaceFeatures,
} from "./components/ThreadGraphWorkspacePanelLazy";
import {
  GraphChatThreadChatPanel,
  type GraphChatThreadUsageSummary,
} from "./components/graph-chat/GraphChatThreadChatPanel";
import { formatCompactUsd } from "./components/timeline/tokenFormatting";

import { localFileHref, relativeWorkspacePath } from "./components/workspacePaths";

function summarizeThreadUsage(
  detail: ThreadDetailDto,
): GraphChatThreadUsageSummary {
  return detail.turns.reduce<GraphChatThreadUsageSummary>(
    (summary, turn) => {
      const usage = turn.tokenUsage?.total;
      if (!usage) {
        return summary;
      }
      return {
        input: summary.input + usage.inputTokens,
        output: summary.output + usage.outputTokens,
        cache: summary.cache + usage.cachedInputTokens,
        cacheWrite: summary.cacheWrite + (usage.cacheWriteInputTokens ?? 0),
        priceUsd: summary.priceUsd + (turn.priceEstimate?.totalUsd ?? 0),
        pricedTurns: summary.pricedTurns + (turn.priceEstimate ? 1 : 0),
        turns: summary.turns + 1,
      };
    },
    {
      input: 0,
      output: 0,
      cache: 0,
      cacheWrite: 0,
      priceUsd: 0,
      pricedTurns: 0,
      turns: 0,
    },
  );
}

function formatTopbarTokenCount(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "0";
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}m`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  }
  return String(Math.round(value));
}

function formatTopbarUsageSummary(usage: GraphChatThreadUsageSummary | null) {
  if (!usage || usage.turns <= 0) {
    return translate("workbench.waitingForAgentUsage");
  }
  const baseTokenParts = `in ${formatTopbarTokenCount(usage.input)} / out ${formatTopbarTokenCount(
    usage.output,
  )} / cache read ${formatTopbarTokenCount(usage.cache)}`;
  const tokenParts =
    usage.cacheWrite > 0
      ? translate("workbench.cacheWrite", { value1: baseTokenParts, value2: formatTopbarTokenCount(usage.cacheWrite) })
      : baseTokenParts;
  return usage.pricedTurns > 0
    ? `${tokenParts} / cost ${formatCompactUsd(usage.priceUsd)}`
    : tokenParts;
}

function isRenderableHistoryItem(
  value: unknown,
): value is ThreadHistoryItemDto {
  return Boolean(
    value &&
    typeof value === "object" &&
    typeof (value as { id?: unknown }).id === "string" &&
    typeof (value as { kind?: unknown }).kind === "string",
  );
}

/**
 * The workspace side panels inspect the same transcript as the timeline. A
 * malformed historical event should be omitted once at the surface boundary,
 * rather than allowing an optional item from a streamed payload to blank the
 * entire screen.
 */
function sanitizeThreadDetailHistory(detail: ThreadDetailDto): ThreadDetailDto {
  // Well-formed items keep their array, and a turn with nothing to drop keeps
  // its object: the rows are memoised by identity, and a new object for every
  // turn on every update made the whole transcript render again.
  const sanitizeItems = (items: unknown): ThreadHistoryItemDto[] =>
    Array.isArray(items) ? (items.every(isRenderableHistoryItem) ? items : items.filter(isRenderableHistoryItem)) : [];

  return {
    ...detail,
    turns: Array.isArray(detail.turns)
      ? detail.turns.map((turn) => {
          const items = sanitizeItems(turn.items);
          return items === turn.items ? turn : { ...turn, items };
        })
      : [],
    ...(detail.liveItems
      ? {
          liveItems: {
            ...detail.liveItems,
            items: sanitizeItems(detail.liveItems.items),
          },
        }
      : {}),
  };
}

export interface ThreadDetailSurfaceProps {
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
  settingsSections?: import("./components/SettingsPanels").SettingsSection[];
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
  timelineProps?: Partial<
    Omit<ThreadTimelineProps, "threadId" | "turns" | "liveOutput" | "adapter">
  >;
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
  shellPanelComponent?: ForwardRefExoticComponent<
    {
      threadId: string;
      shellAdapter: NonNullable<ThreadDetailUiAdapter["shell"]>;
      isVisible?: boolean;
      showHeader?: boolean;
      showFloatingToolbox?: boolean;
      onBackToChat?: (() => void) | undefined;
      effectiveTheme?: "light" | "dark";
      onStateChange?: (state: ThreadShellControlState) => void;
    } & RefAttributes<ThreadShellPanelHandle>
  >;
  shellContent?: ReactNode;
  openingMeta?: ThreadOpeningMeta | null;
  loadingContent?: ReactNode;
  emptyContent?: ReactNode;
}

export function ThreadDetailSurface({
  threads,
  detail: rawDetail,
  loading,
  error,
  status = null,
  plugins: providedPlugins,
  adapter,
  metaContent,
  settingsContent,
  globalSettingsContent,
  settingsSections,
  settingsExtraContent,
  settingsTitle,
  settingsDescription,
  renderRailSettings,
  settingsDialogOpen,
  onSettingsDialogOpenChange,
  mobileHeaderAction,
  appMenuButton,
  appNavigationMenu,
  workspaceReturnHref,
  restrictedNavigation,
  scopedSettings,
  onWorkspaceReturn,
  threadActionsButton,
  surfaceActions,
  workbench,
  deviceMonitor,
  floatingPanel,
  workspaceContent,
  workspaceTitle,
  workspaceActions,
  workspaceFeatures,
  workspaceFocusPathRequest = null,
  onNewThreadTitle,
  beforeTimelineContent,
  errorContent,
  workspaceMissingContent,
  dialogs,
  currentThreadId,
  currentWorkspaceId,
  currentWorkspaceLabel,
  onCloseAppNavigation,
  presentation = "workspace",
  className = "thread-detail-surface relative flex h-full min-h-0 flex-1 flex-col overflow-hidden",
  activeView = "chat",
  liveOutput = "",
  timelineProps,
  composerProps,
  shellComposerProps,
  useFloatingMobileComposer = false,
  floatingMobileComposerBottomOffset = 0,
  composerHostRef,
  shellPanelRef,
  shellEffectiveTheme = "dark",
  shellThemeMode = shellEffectiveTheme,
  onShellThemeModeChange,
  onShellStateChange,
  shellUnavailableContent,
  shellDisconnectedContent,
  timelineComponent: TimelineComponent = ThreadTimeline,
  shellPanelComponent: ShellPanelComponent = ThreadShellPanel,
  shellContent,
  openingMeta,
  loadingContent,
  emptyContent,
}: ThreadDetailSurfaceProps) {
  const { locale } = useI18n();
  const detail = useMemo(
    () => (rawDetail ? sanitizeThreadDetailHistory(rawDetail) : null),
    [rawDetail],
  );
  const contextPlugins = usePlugins();
  const plugins =
    providedPlugins ?? contextPlugins ?? createDefaultPluginContextValue();
  const {
    getImageAssetUrl,
    loadHistoryItemDetail,
    loadTurnDetail,
    openWorkspaceFile,
    openThread,
    cancelPendingSteer,
  } = adapter;
  // One resolver (and its cache) per thread workspace. Rebuilding it with the
  // timeline adapter, whose callbacks change while the user types, made every
  // verified path link drop and come back.
  const workspaceAdapterRef = useRef(adapter.workspace);
  workspaceAdapterRef.current = adapter.workspace;
  const hasWorkspaceAdapter = Boolean(adapter.workspace);
  const resolveWorkspacePath = useMemo(
    () => {
      if (!hasWorkspaceAdapter || !detail?.thread.id || !detail.workspace.absPath) return undefined;
      const workspace: Pick<ThreadWorkspaceAdapter, 'listTree' | 'statLinkedFile'> = {
        listTree: input => workspaceAdapterRef.current!.listTree(input),
        ...(adapter.workspace?.statLinkedFile
          ? { statLinkedFile: input => workspaceAdapterRef.current!.statLinkedFile!(input) }
          : {}),
      };
      return createWorkspacePathResolver(workspace, { threadId: detail.thread.id, workspaceId: detail.workspace.id }, detail.workspace.absPath);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasWorkspaceAdapter, Boolean(adapter.workspace?.statLinkedFile), detail?.thread.id, detail?.workspace.id, detail?.workspace.absPath],
  );
  const timelineAdapter = useMemo(
    () => ({
      ...(getImageAssetUrl
        ? {
            getImageAssetUrl: (input: {
              threadId: string;
              path: string;
              variant?: ThreadImageAssetVariant;
            }) =>
              input.variant
                ? getImageAssetUrl(input.path, input.variant)
                : getImageAssetUrl(input.path),
          }
        : {}),
      resolveHref: (href: string) => {
        const path = localFileHref(href, typeof window === 'undefined' ? undefined : window.location.origin);
        if (!path) return href;
        if (!detail || !adapter.workspace?.getRawFileUrl) return '';
        const relative = relativeWorkspacePath(path, detail.workspace.absPath);
        if (relative === null && !adapter.workspace.statLinkedFile) return '';
        return adapter.workspace.getRawFileUrl({threadId: detail.thread.id, workspaceId: detail.workspace.id, path: relative ?? path});
      },
      ...(adapter.workspacePending ? { resolveHrefPending: true } : {}),
      workspaceRootPath: detail?.workspace.absPath,
      ...(resolveWorkspacePath ? { resolveWorkspacePath } : {}),
      onOpenLinkedThread: openThread,
      ...(adapter.getThreadHref ? { getThreadHref: adapter.getThreadHref } : {}),
      ...(adapter.describeThread ? { describeThread: adapter.describeThread } : {}),
      ...(openWorkspaceFile ? { onOpenWorkspaceFile: openWorkspaceFile } : {}),
      ...(loadHistoryItemDetail
        ? { onLoadHistoryItemDetail: loadHistoryItemDetail }
        : {}),
      ...(loadTurnDetail ? { onLoadTurnDetail: loadTurnDetail } : {}),
      ...(cancelPendingSteer ? { cancelPendingSteer } : {}),
      ...(adapter.editTurn ? { onEditTurn: adapter.editTurn } : {}),
      ...(adapter.turnChanges ? { turnChanges: adapter.turnChanges } : {}),
      ...(adapter.openTurnInGit ? { onOpenTurnInGit: adapter.openTurnInGit } : {}),
      ...(adapter.forkTurn ? { onForkTurn: adapter.forkTurn } : {}),
      onRetryPrompt: (prompt: string) => adapter.sendPrompt({ prompt }),
    }),
    [
      adapter.editTurn,
      adapter.turnChanges,
      adapter.openTurnInGit,
      adapter.forkTurn,
      adapter.sendPrompt,
      resolveWorkspacePath,
      detail?.workspace.absPath,
      detail?.workspace.id,
      detail?.thread.id,
      adapter.workspace,
      adapter.workspacePending,
      adapter.getThreadHref,
      adapter.describeThread,
      cancelPendingSteer,
      getImageAssetUrl,
      loadHistoryItemDetail,
      loadTurnDetail,
      openWorkspaceFile,
      openThread,
    ],
  );
  const terminalPanelEnabled = plugins
    .getThreadPanels()
    .some((panel) => panel.kind === "terminal");
  const threadUsageSummary = useMemo(
    () => (detail ? summarizeThreadUsage(detail) : null),
    [detail],
  );
  const topbarUsageLabel = useMemo(
    () => formatTopbarUsageSummary(threadUsageSummary),
    [threadUsageSummary, locale],
  );
  const transcriptItemCount = useMemo(
    () =>
      detail
        ? detail.turns.reduce(
            (count, turn) => count + turn.items.length,
            detail.liveItems?.items.length ?? 0,
          )
        : 0,
    [detail],
  );
  const resolvedWorkspaceContent =
    workspaceContent ??
    (detail ? (
      <ThreadGraphWorkspacePanel
        detail={detail}
        status={status}
        plugins={plugins}
        workspaceAdapter={adapter.workspace ?? null}
        metaContent={metaContent}
        settingsContent={settingsContent}
        activeView={activeView}
        features={workspaceFeatures}
        focusPathRequest={workspaceFocusPathRequest}
      />
    ) : null);

  // While a thread loads, keep the real chat panel frame and composer mounted
  // with the transcript skeleton in place, without leaking a prior thread's
  // detail or flashing when the real detail arrives.
  const pending = !detail && loading;
  const pendingContent = loadingContent ?? <ThreadOpeningSkeleton meta={openingMeta} />;
  // The page's failure and a missing workspace folder are not banners over the
  // conversation: a quiet mark on the composer's edge says why on a tap. Without
  // a composer in view (the terminal view) the mark keeps a slim row instead.
  // A host's own `errorContent`/`workspaceMissingContent` still renders as given.
  const workspaceMissing = !pending && detail?.workspacePathStatus === "missing";
  const pageMark = [
    error && !loading && !errorContent ? error : null,
    workspaceMissing && !workspaceMissingContent && detail
      ? `${translate("workbench.workspacePathMissing")}\n${detail.workspace.absPath}`
      : null,
  ].filter(Boolean).join("\n\n") || null;
  const pageMarkOnComposer = Boolean(pageMark && composerProps && activeView === "chat");
  const chatComposerProps = useMemo(
    () => composerProps && pageMarkOnComposer && pageMark
      ? { ...composerProps, error: composerProps.error ? `${composerProps.error}\n\n${pageMark}` : pageMark }
      : composerProps,
    [composerProps, pageMark, pageMarkOnComposer],
  );
  const defaultContent = detail || pending ? (
    <div className={className}>
      {floatingPanel ? (
        <div className="fixed right-3 top-20 z-50 lg:absolute lg:right-4 lg:top-16">
          {floatingPanel}
        </div>
      ) : null}
      {error && !loading ? errorContent : null}
      {workspaceMissing ? workspaceMissingContent : null}
      {pageMark && !pageMarkOnComposer ? (
        <div className="thread-detail-error-mark flex shrink-0 justify-end px-4 py-1 sm:px-6">
          <ErrorMark message={pageMark} />
        </div>
      ) : null}
      <div
        className={
          activeView === "chat" ? "flex min-h-0 flex-1 flex-col" : "hidden"
        }
      >
        <GraphChatThreadChatPanel
          detail={detail}
          {...(pending ? { timelinePending: pendingContent } : {})}
          adapter={adapter}
          timelineAdapter={timelineAdapter}
          TimelineComponent={TimelineComponent}
          liveOutput={liveOutput}
          transcriptItemCount={transcriptItemCount}
          useFloatingMobileComposer={useFloatingMobileComposer}
          floatingDesktopComposer={Boolean(workbench)}
          floatingMobileComposerBottomOffset={
            floatingMobileComposerBottomOffset
          }
          {...(beforeTimelineContent ? { beforeTimelineContent } : {})}
          {...(chatComposerProps ? { composerProps: chatComposerProps } : {})}
          {...(timelineProps ? { timelineProps } : {})}
          {...(composerHostRef ? { composerHostRef } : {})}
        />
      </div>
      <div
        className={
          activeView === "shell" ? "flex min-h-0 flex-1 flex-col" : "hidden"
        }
      >
        {pending || !detail ? (activeView === "shell" ? pendingContent : null) : shellContent ??
          (detail.thread.isLoaded && terminalPanelEnabled && adapter.shell ? (
            <ShellPanelComponent
              ref={shellPanelRef}
              threadId={detail.thread.id}
              shellAdapter={adapter.shell}
              effectiveTheme={shellEffectiveTheme}
              isVisible={activeView === "shell"}
              showHeader={false}
              onBackToChat={shellComposerProps?.onToggleView}
              showFloatingToolbox={false}
              {...(onShellStateChange
                ? { onStateChange: onShellStateChange }
                : {})}
            />
          ) : detail.thread.isLoaded && !terminalPanelEnabled ? (
            (shellUnavailableContent ?? (
              <div className="flex min-h-0 flex-1 items-center justify-center p-4 sm:p-6">
                <div className="thread-empty-surface max-w-md rounded-[1.6rem] border px-6 py-8 text-center">
                  <p className="text-base font-medium text-[var(--theme-fg)]">
                    {translate("workbench.terminalPluginDisabled")}</p>
                  <p className="mt-3 text-sm leading-6 text-[var(--theme-fg-muted)]">
                    {translate("workbench.enableTheTerminalPluginInSettingsTo")}</p>
                </div>
              </div>
            ))
          ) : (
            (shellDisconnectedContent ?? (
              <div className="flex min-h-0 flex-1 items-center justify-center p-4 sm:p-6">
                <div className="thread-empty-surface max-w-md rounded-[1.6rem] border px-6 py-8 text-center">
                  <p className="text-base font-medium text-[var(--theme-fg)]">
                    {translate("workbench.threadDisconnected")}</p>
                  <p className="mt-3 text-sm leading-6 text-[var(--theme-fg-soft)]">
                    {translate("workbench.reconnectThisThreadBeforeCreatingOrAttaching")}</p>
                </div>
              </div>
            ))
          ))}
      </div>
      {dialogs}
    </div>
  ) : (
    (emptyContent ?? (
      <div className="flex flex-1 items-center justify-center px-6 py-12 text-center text-[var(--theme-fg-muted)]">
        {translate("workbench.selectAThreadToInspect")}</div>
    ))
  );

  const surface = (
    <ThreadWorkspaceLayout
      deviceMonitor={deviceMonitor}
      {...(workbench ? { workbench } : {})}
      threads={threads}
      status={status}
      loading={loading}
      error={loading ? null : error}
      viewportConstrained
      currentThreadId={currentThreadId ?? detail?.thread.id}
      // While a thread loads, its title from the index/list rather than "New thread".
      currentThreadLabel={displayThreadTitle(detail?.thread.title ?? openingMeta?.title ?? threads.find(thread => thread.id === (currentThreadId ?? detail?.thread.id))?.title)}
      currentWorkspaceId={currentWorkspaceId ?? detail?.thread.workspaceId}
      currentWorkspaceLabel={currentWorkspaceLabel ?? detail?.workspace.label ?? openingMeta?.workspaceLabel}
      harnessLabel={composerProps?.agentLabel}
      sessionLabel={detail?.thread.providerSessionId ?? detail?.thread.id}
      usageLabel={topbarUsageLabel}
      threadActionsButton={threadActionsButton}
      topbarActions={surfaceActions}
      metaContent={metaContent}
      settingsContent={settingsContent}
      globalSettingsContent={globalSettingsContent}
      settingsSections={settingsSections}
      settingsExtraContent={settingsExtraContent}
      settingsTitle={settingsTitle}
      settingsDescription={settingsDescription}
      renderRailSettings={renderRailSettings}
      {...(settingsDialogOpen !== undefined ? { settingsDialogOpen } : {})}
      {...(onSettingsDialogOpenChange ? { onSettingsDialogOpenChange } : {})}
      mobileHeaderAction={mobileHeaderAction}
      effectiveTheme={shellEffectiveTheme}
      themeMode={shellThemeMode}
      appMenuButton={appMenuButton}
      appNavigationMenu={appNavigationMenu}
      workspaceReturnHref={workspaceReturnHref}
      restrictedNavigation={restrictedNavigation}
      {...(scopedSettings ? { scopedSettings } : {})}
      {...(onWorkspaceReturn ? { onWorkspaceReturn } : {})}
      showMobileAppMenu={Boolean(appMenuButton)}
      showMobileThreadNavToggle={presentation !== "embedded-single-thread"}
      showMobileNewThreadShortcut={false}
      hideRoomsRail={presentation === "embedded-single-thread"}
      onOpenThread={adapter.openThread}
      workspaceContent={resolvedWorkspaceContent}
      workspaceTitle={workspaceTitle ?? translate("workbench.workspace")}
      workspaceActions={workspaceActions}
      {...(workspaceFocusPathRequest
        ? { workspaceRevealRequestKey: workspaceFocusPathRequest.requestId }
        : {})}
      {...(onNewThreadTitle ? { onNewThreadTitle } : {})}
      {...(onCloseAppNavigation ? { onCloseAppNavigation } : {})}
      {...(onShellThemeModeChange
        ? { onThemeModeChange: onShellThemeModeChange }
        : {})}
      {...(adapter.getThreadHref
        ? { getThreadHref: adapter.getThreadHref }
        : {})}
      {...(adapter.getNewThreadHref
        ? { getNewThreadHref: adapter.getNewThreadHref }
        : {})}
      {...(adapter.renderNewThreadDialogContent
        ? { renderNewThreadDialogContent: adapter.renderNewThreadDialogContent }
        : {})}
      {...(adapter.openNewThread
        ? { onOpenNewThread: adapter.openNewThread }
        : {})}
      {...(adapter.renameThread
        ? { onRenameThread: adapter.renameThread }
        : {})}
      {...(adapter.deleteThread
        ? { onDeleteThread: adapter.deleteThread }
        : {})}
    >
      {defaultContent}
    </ThreadWorkspaceLayout>
  );

  if (providedPlugins) {
    return (
      <PluginContext.Provider value={plugins}>{surface}</PluginContext.Provider>
    );
  }

  return surface;
}
