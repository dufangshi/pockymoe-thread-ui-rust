import './styles/usage-colors.css';
import './styles/agent-art.css';
import './styles/base.css';
import './styles/form-controls.css';
import './styles/timeline-shell.css';
import './styles/layout-workspace.css';
import './styles/history-markdown.css';
import './styles/composer-plan.css';
import './styles/export-dialog.css';
import './styles/matter-workbench.css';
import './styles/phone-dock.css';
import './styles/composer-compact.css';
import './styles/prompt-editor.css';
import './styles/composer-context.css';
import './styles/composer-model-picker.css';
import './styles/mermaid-diagrams.css';
import './styles/plugin-reports.css';
import './styles/terminal-panel.css';
import './styles/transcript-log.css';
import './styles/thread-map.css';
import './styles/attachments.css';
import './styles/copy.css';
import './styles/quotes.css';
import './styles/touch.css';

export { CopyButton, useCopy } from './components/copy/CopyButton';
export { formatFileSize } from './components/attachments/attachmentFiles';
export { formatReasoningEffortLabel } from './components/composer/composerUtils';
export { shortModelName } from './components/timeline/TurnModels';
export type { ComposerUploadProgressState } from './components/composer/ComposerUploadProgress';
export { copyText } from './components/shell/terminalClipboard';
export { PathChip } from './components/copy/PathChip';
export { MiddleName } from './components/copy/MiddleName';
export { ErrorMark } from './components/copy/ErrorMark';
export { Select, type SelectProps, type SelectOption } from './components/Select';
export { formatShortcut, isMacPlatform, matchesModKey, matchesSendModKey, setHostPlatform, type ShortcutModifiers } from './components/shortcuts';
export { useMenuKeyboard } from './components/menu/useMenuKeyboard';
export { closeSecondaries } from './components/menu/useExclusiveSecondary';
export { useModalFocus } from './components/menu/useModalFocus';
export { useLongPress } from './components/menu/useLongPress';
export { confirmAsync } from './components/menu/confirmAsync';
export { PROMPT_LAYER_ATTR, inPromptLayer, isPromptOpen, promptLayerRoot } from './components/layers/promptLayer';
export { StatusMark, navigationStatusLabel } from './components/StatusMark';
export { AgentChip, useAgentArt, agentMonogram } from './components/AgentChip';
export { displayThreadTitle, DEFAULT_THREAD_TITLE } from './components/threadTitle';

export type {
  DescribeThread,
  ShellSocketConnection,
  ShellSocketHandlers,
  ThreadDetailUiAdapter,
  ThreadLinkInfo,
  ThreadImageAssetVariant,
  ThreadShellAdapter,
  ThreadTimelineAdapter,
  ThreadWorkspaceAdapter,
} from './adapters';
export type {
  PromptAttachmentUpload,
  SendPromptInput,
  ThreadShellControlState,
} from './types';

export {
  ThreadComposer,
  type ThreadComposerProps,
  type ComposerSendShortcut,
} from './components/ThreadComposer';
export type { ThreadContextInspector } from './components/composer/ComposerContextControl';
export type { SubscriptionUsageModel } from './components/composer/ComposerSubscriptionUsage';
export {
  modelFactsFromCatalog,
  type ComposerModelPickerSource,
  type ComposerModelSwitching,
  type HandoffSummary,
  type ModelFacts,
  type ModelPickerAgent,
} from './components/composer/modelPicker/modelPickerLogic';
export { ModelChip, PermissionChip } from './components/composer/OptionChips';
export { ComposerSheetWindow, useIsPhone, useTouchKeyboard } from './components/composer/ComposerSheet';
export { TokenUsageCost, type TokenUsageCostProps } from './components/timeline/TokenUsageCost';
export {
  ThreadCards,
  ThreadWorkspaceLayout,
} from './components/ThreadWorkspaceLayout';
export {
  ThreadTimeline,
  type ThreadTimelineProps,
} from './components/ThreadTimeline';
export {
  ThreadReadingStateStore,
  threadReadingStateStore,
  threadReadingStateKey,
  getThreadReadingState,
  peekThreadReadingState,
  getInitialThreadFollowTail,
  updateThreadReadingState,
  setPinnedThreadReadingKeys,
  flushThreadReadingState,
  clearThreadReadingState,
  type ThreadReadingState,
  type ThreadScrollAnchor,
} from './components/timeline/readingState';
export {
  ThreadShellPanel,
  type ThreadShellPanelHandle,
} from './components/ThreadShellPanel';
export type { TerminalPaths } from './components/shell/terminalLinks';
export { SingleShellTerminal } from './components/shell/SingleShellTerminal';
export {
  MemoizedThreadGraphWorkspacePanel,
  ThreadGraphWorkspacePanel,
  type ThreadGraphWorkspaceFeatures,
  type ThreadGraphWorkspacePanelProps,
  type WorkspaceTab,
} from './components/ThreadGraphWorkspacePanelLazy';
export { ConfirmDialog } from './components/ConfirmDialog';
export { isStaleBuildError, RenderErrorBoundary, RenderErrorFallback } from './components/RenderErrorBoundary';
export {
  ExportTranscriptDialog,
  ThreadActionsDialog,
  type CreateThreadShareInput,
  type ThreadActionsDialogProps,
  type OwnProfileOffer,
  type ThreadShareSummary,
  type ThreadShareScope,
} from './components/ExportTranscriptDialog';
export { LongTextDialog } from './components/LongTextDialog';
export {
  formatLongTimestamp,
  formatRelativeTime,
  formatShortTimestamp,
  historyItemAccentClassName,
  historyItemLabel,
  threadStatusClassName,
  threadStatusLabel,
  turnStatusLabel,
} from './components/threadPresentation';
export { hasLikelyMarkdownSyntax } from './components/markdownHeuristics';
export {
  ThreadDetailSurface,
  type ThreadDetailSurfaceProps,
} from './ThreadDetailSurface';

export {
  createDefaultPluginContextValue,
  PluginContext,
  mergePluginState,
  pluginCapabilities,
  type PluginContextValue,
} from './plugins/plugin-context';
export { PluginProvider } from './plugins/PluginProvider';
export { usePlugins } from './plugins/usePlugins';
export { PluginActionOutput } from './plugins/PluginActionOutput';
export { PluginSettingsButton } from './plugins/PluginSettingsButton';
export {
  ThreadPluginScope,
  useDevicePlugins,
} from './plugins/ThreadPluginScope';
export { ThreadPluginsControl } from './plugins/ThreadPluginsControl';
export type {
  ArtifactRenderContext,
  FrontendPluginModule,
  PluginSettingsSnapshot,
  PluginSettingsContext,
  PluginSettingsContribution,
  MessagePresentation,
  MessagePresentationContext,
  PluginActionOutputContext,
  InlineCodeRenderContext,
  ThreadPanelContribution,
  WebPanelContribution,
  UpstreamConnectionHost,
  UpstreamConnectionPickerProps,
  UpstreamConnectionPickerValue,
  UpstreamConnectionProtocol,
  ThreadPluginAdapter,
  ThreadPluginDto,
  ThreadPluginSettingsInput,
  ThreadPluginSettingsSnapshot,
} from './plugins/plugin-types';
export type { PluginProviderAdapter } from './plugins/PluginProvider';
export {
  AppShellNavContext,
  useAppShellNav,
  type AgentBackendId,
  type AppShellNavContextValue,
  type PhoneHand,
  type ThemeMode,
} from './app-shell/AppShellNavContext';
export { PhoneHandChoice } from './app-shell/PhoneHandChoice';
export {
  AppShellMenuButton,
  AppShellNavigationMenu,
  AppShellSettingsDialog,
  type AppShellNavigationItem,
  type AppShellNavigationMenuProps,
  type AppShellSettingsDialogProps,
} from './app-shell/AppShellNavigation';
export { ThreadGlanceDetails, type LoadThreadGlance } from './components/workbench/ThreadGlance';
export type { MatterWorkbenchOptions, ThreadMenuContext, ThreadRowActions, WorkbenchFileTab, WorkbenchListStatus, WorkbenchThread, WorkbenchNotification, WorkbenchToolPanel } from './components/MatterWorkbench';
export { MatterWorkbench } from './components/MatterWorkbench';
export { tabAfterClosing } from './components/tabFolders';
export type { TabFolderActions, WorkbenchTabFolder, WorkbenchTabFolders } from './components/tabFolders';
export type { ThreadMapProps, MapScope, MapDeviceExtras, MapDeviceMenuItem } from './components/threadMap/types';
export { ThreadMap } from './components/threadMap/ThreadMap';
export { ThreadMapDialog } from './components/threadMap/ThreadMapDialog';
export { squarify, type MapRect } from './components/threadMap/squarify';
export type { ThreadMapDevice, ThreadMapPrice, ThreadMapThread, ThreadMapWorkspace } from './components/threadMap/model';
export { PublicTranscript, transcriptSnapshot, type PublicTranscriptSnapshot } from './components/PublicTranscript';

export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./components/graph-ui/Dialog";
export { SettingsPanels, type SettingsGroup, type SettingsSection } from './components/SettingsPanels';

export { I18nProvider, LanguageSwitcher, useI18n, initializeI18n, getLocale, setLocale, translate, t, formatDate, formatNumber, normalizeLocale, detectLocale, LOCALE_STORAGE_KEY, LOCALE_OPTIONS, SUPPORTED_LOCALES, DEFAULT_LOCALE } from './i18n';
export type { Locale, TranslationKey, TranslationValues } from './i18n';
export {
  ConversationSearchScopePicker,
  ConversationSearchExcerpt,
  type ConversationSearchScope,
} from './components/ConversationSearchControls';
export { coveredByWindow, matchingCommands, matchingThreads, recentConversations, useAppCommands, useWorkbenchPalette, WorkbenchPaletteContext, type SearchMode, type WorkbenchCommand, type WorkbenchPalette } from './components/workbench/commandPalette';

export type { WorkspaceDocumentSnapshot, WorkspaceDocumentSaveInput, WorkspaceSaveReceipt } from "./adapters";
export { confirmWorkspaceDocumentLeave, getDirtyWorkspaceDocumentCount, approveWorkspaceDocumentUnloadOnce, prepareWorkspaceDocumentUnloadApproval, revokeWorkspaceDocumentUnloadApproval } from "./components/graph-workspace/explorer/workspaceDocuments";
export { GraphHtmlPreview } from './components/graph-workspace/GraphHtmlPreview';
export { buildComposerAttachmentDrafts, resolveModelSupportsImages } from './components/composer/composerUtils';
export { closeFilesPatch, openFilesPatch, splitShown, useWorkbenchPresentation } from "./components/workbench/presentation";
export type { WorkbenchPresentation, ReferenceMode } from "./components/workbench/presentation";
export type { WorkbenchInspector, WorkbenchPanelsOptions } from "./components/workbench/WorkbenchPanels";
export type { WorkbenchToolPanelControls } from "./components/workbench/toolPanel";

export { SettingsDialog } from './components/SettingsDialog';
export { useSheetViewport } from './components/useSheetViewport';

export { createWorkspacePathResolver } from './components/workspacePathLinks';
export { localFileHref, relativeWorkspacePath } from './components/workspacePaths';

export {
  CSS_VARIABLES_SYNTAX_THEME,
  getGraphChatHighlighter,
  grammarForLanguage,
  syntaxThemeFor,
  type HighlighterCore,
  type ThemedToken,
} from './components/graph-chat/graphChatShiki';
export { languageForPath } from './components/graph-workspace/workspaceTree';
export { offersAutoApproval, PERMISSION_LABEL, permissionHint, permissionModeOf, type PermissionMode } from './components/permission/permissionMode';
export { GraphChatThreadChatPanel } from './components/graph-chat/GraphChatThreadChatPanel';

export { THEME_FEATURES, isThemeFeature, useThemeFeature, documentThemeFeatures, type ThemeFeature } from './components/themeHooks';
export { THEME_AGENT_KEYS, THEME_AGENT_KEY_PATTERN, agentDisplayName, agentKeyBase, agentKeyOf, isAcpAgentKey, themeAgentKey, themeAgentName, threadAgentKey, threadThemeAgentKey, type HarnessProtocol } from './components/themeAgent';
export { ThreadLoadingIndicator } from './components/ThreadLoadingIndicator';
export { ThreadOpeningBar, ThreadOpeningSkeleton, ThreadRefreshingBanner, type ThreadOpeningMeta } from './components/ThreadOpeningIndicator';

export { TurnNotificationButton } from './components/timeline/TurnNotificationButton';
import './styles/notifications.css';
import './styles/requests.css';
import './styles/diff-words.css';
import './styles/changes.css';
import './styles/turn-outline.css';
import './styles/option-chips.css';
import './styles/thread-glance.css';
// The bundle injects exactly the sheets imported here; styles.css is only the source list.

export { ImageFallbackProvider, ImageRecoveryProvider, ImageDiagnosisProvider } from './components/RecoverableImage';

export { PersistentWorkbenchNavigation } from "./components/MatterWorkbench";
export { useVisibleClock } from './visibleClock';
export { createSubagentDirectory, SubagentDirectoryContext, type SubagentDirectory, type SubagentInfo } from './components/timeline/subagents';

import './styles/request-animations.css';
import './styles/status-motion.css';
export { installStatusMotion } from './statusMotion';

export type { PromptQuote } from './components/composer/promptQuotes';
export type { ComposerFileMatch, ComposerFileSearch } from './components/composer/fileMentions';
export type { ComposerBranch } from './components/composer/ComposerBranchLine';
export { promptHistoryFromTurns } from './components/composer/promptHistory';
export { measureSelectionOffset, serializeEditorPrompt, snapshotEditorSelection, type PromptEditor } from './components/composer/prompt/document';
export { clipQuote, composeQuotedPrompt } from './components/composer/promptQuotes';
export type { InsertQuoteOptions, QuoteAnnotation, QuoteMenu, QuoteScope, SideChatQuote } from './components/quotes/QuoteScope';
export { flashPlace, notesAtLine, QuoteNotes, useQuoteNotes, type QuoteNote } from './components/quotes/quoteNotes';
export { LineNote, LineNoteEditor } from './components/quotes/LineNote';
export { QuoteCommentEditor } from './components/quotes/QuoteCommentEditor';
export { QuoteScopeContext, useQuoteScope } from './components/quotes/QuoteScope';
export { pendingRequestOf } from './components/requests/waitingFor';

export { diffTokenColor, diffWordMarks, markTokens, type DiffLineSide, type MarkedToken, type WordRange } from './components/diff/wordMarks';

export { ChangesButton } from './components/changes/ChangesFigure';
export { ChangeLetter } from './components/changes/ChangeLetter';
export {
  buildFileChanges, CHANGE_LETTER, changePath, FileChangesContext, useFileChanges,
  type FileChange, type FileChanges, type FileChangesLink, type FileChangesSource,
} from './components/changes/fileChanges';
