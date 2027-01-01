import type {
  CollaborationModeDto,
  ModelOptionDto,
  ReasoningEffortDto,
  ThreadContextUsageDto,
  ThreadForkTurnOptionDto,
  ThreadGoalDto,
  ThreadHooksDto,
  ThreadMcpServersDto,
  ThreadSkillsDto,
  UpdateThreadSettingsInput,
} from '@pockymoe/shared';

import type { ThreadShellControlState } from '../../types';
import type { ThreadContextInspector } from './ComposerContextControl';
import type { ComposerForkAgentChoice } from './ComposerForkPanels';
import type { ComposerModelPickerSource } from './modelPicker/modelPickerLogic';
import {
  toolboxItemClassName,
  toolboxItemActive,
  toolboxItemDisabled,
  toolboxItemStatus,
  type ComposerToolboxItem,
} from './composerToolbox';
import { offersAutoApproval, permissionSettings, type PermissionMode } from '../permission/permissionMode';
import type {
  ComposerAttachmentMenuProps,
  ComposerPermissionMenuProps,
  ComposerSettingsToolbarProps,
  ComposerShellToolsPanelProps,
  ComposerSlashToolboxProps,
  ComposerToolbarProps,
} from './ComposerToolbar';
import type {
  HookScope,
  HooksPanelMode,
  McpPanelMode,
  SettingsMenu,
  SlashPanelState,
  SlashPanelView,
} from './types';

export interface ComposerToolbarCapabilities {
  compact?: boolean;
  hostConfigFiles: boolean;
  hookTrust: boolean;
  mcpConfigEditing: boolean;
  planMode: boolean;
  forkFromTurn: boolean;
  /** A model chosen mid-turn applies from the turn's next model call. */
  liveModelSwitch?: boolean;
  autoApproval?: boolean;
}

export interface UseComposerToolbarPropsInput {
  /** Overall upload of this prompt's files, 0–1, while they go ahead of it. */
  sendProgress?: number | null;
  /** Why the send key cannot send right now. */
  sendUnavailable?: string | null;
  isShellView: boolean;
  canToggleShellView: boolean;
  isMobileShell: boolean;
  shellPromptLabel: string | null;
  openMenu: SettingsMenu;
  toolbarClassName: string;
  iconButtonClassName: string;
  menuClassName: string;
  menuItemClassName: string;
  panelButtonClassName: string;
  chipButtonClassName: string;
  inlineToggleClassName: string;
  sendButtonBaseClassName: string;
  slashPanelView: SlashPanelView;
  availableToolboxItems: ComposerToolboxItem[];
  busy: boolean;
  settingsBusy: boolean;
  compactBusy: boolean;
  forkBusy: boolean;
  forkError?: string | null;
  fastMode: boolean;
  goalComposeMode: boolean;
  goalBusy: boolean;
  goalStatus: ThreadGoalDto['status'] | undefined;
  activeView: 'chat' | 'shell';
  disabled: boolean;
  promptEmpty?: boolean;
  model: string | null | undefined;
  agent?: string | undefined;
  modelOptions: ModelOptionDto[];
  contextUsage: ThreadContextUsageDto | null | undefined;
  contextInspector?: ThreadContextInspector | null | undefined;
  onCompact?: (() => Promise<void> | void) | undefined;
  onOpenHarness?: (() => void) | undefined;
  modelPicker?: ComposerModelPickerSource | undefined;
  forkAgents?: ComposerForkAgentChoice | null | undefined;
  reasoningEffort: ReasoningEffortDto | null | undefined;
  supportedEfforts: ModelOptionDto['supportedReasoningEfforts'];
  displayedCollaborationMode: CollaborationModeDto;
  /** What the agent may do without asking; null when it cannot be changed here. */
  permissionMode?: PermissionMode | null;
  /** A turn is running: some agents take a stricter permission only from the next one. */
  turnRunning?: boolean;
  sendButtonLabel: string;
  sendButtonClassName: string;
  modelControlsDisabled: boolean;
  effortControlsDisabled: boolean;
  effortControlTitle: string;
  forkTurnOptionsState: SlashPanelState<ThreadForkTurnOptionDto[]>;
  skillsState: SlashPanelState<ThreadSkillsDto>;
  goalState: ComposerSlashToolboxProps['goalState'];
  goalHistory: ComposerSlashToolboxProps['goalHistory'];
  copiedSkillName: string | null;
  hooksPanelMode: HooksPanelMode;
  hooksState: SlashPanelState<ThreadHooksDto>;
  hookConfigBusy: boolean;
  hookConfigError: string | null;
  hookConfigSuccess: string | null;
  editingHookTarget: ComposerSlashToolboxProps['editingHookTarget'];
  hookScope: HookScope;
  hookEventName: ComposerSlashToolboxProps['hookEventName'];
  hookMatcher: string;
  hookCommand: string;
  hookTimeoutSec: string;
  hookStatusMessage: string;
  mcpPanelMode: McpPanelMode;
  mcpState: SlashPanelState<ThreadMcpServersDto>;
  mcpConfigPath: string | null;
  mcpConfigError: string | null;
  mcpConfigSuccess: string | null;
  mcpConfigBusy: boolean;
  mcpHttpName: string;
  mcpHttpUrl: string;
  mcpRawBlock: string;
  capabilities: ComposerToolbarCapabilities;
  /** What follows a typed `/`, filtering the toolbox; null when not opened by typing. */
  slashQuery?: string | null;
  slashActive?: number;
  shellControlState: ThreadShellControlState | null;
  onToggleView?: () => void;
  onDismissPromptFocus: () => void;
  onSetOpenMenu: ComposerToolbarProps['onSetOpenMenu'];
  onToolboxItemClick: ComposerSlashToolboxProps['onToolboxItemClick'];
  onRunTyped?: ComposerSlashToolboxProps['onRunTyped'];
  branch?: ComposerToolbarProps['branch'];
  onSetSlashPanelView: ComposerSlashToolboxProps['onSetSlashPanelView'];
  onViewGoals?: ComposerSlashToolboxProps['onViewGoals'];
  onUpdateGoal: ComposerSlashToolboxProps['onUpdateGoal'];
  onOpenForkTurns: ComposerSlashToolboxProps['onOpenForkTurns'];
  onForkLatest: ComposerSlashToolboxProps['onForkLatest'];
  onForkTurn: ComposerSlashToolboxProps['onForkTurn'];
  onCopySkillInvokeName: ComposerSlashToolboxProps['onCopySkillInvokeName'];
  onResetHookForm: ComposerSlashToolboxProps['onResetHookForm'];
  onSetHooksPanelMode: ComposerSlashToolboxProps['onSetHooksPanelMode'];
  onClearHookConfigStatus: ComposerSlashToolboxProps['onClearHookConfigStatus'];
  onSetEditingHookTarget: ComposerSlashToolboxProps['onSetEditingHookTarget'];
  onSetHookScope: ComposerSlashToolboxProps['onSetHookScope'];
  onSetHookEventName: ComposerSlashToolboxProps['onSetHookEventName'];
  onSetHookMatcher: ComposerSlashToolboxProps['onSetHookMatcher'];
  onSetHookCommand: ComposerSlashToolboxProps['onSetHookCommand'];
  onSetHookTimeoutSec: ComposerSlashToolboxProps['onSetHookTimeoutSec'];
  onSetHookStatusMessage: ComposerSlashToolboxProps['onSetHookStatusMessage'];
  onSaveHook: ComposerSlashToolboxProps['onSaveHook'];
  onStartEditingHook: ComposerSlashToolboxProps['onStartEditingHook'];
  onTrustHook: ComposerSlashToolboxProps['onTrustHook'];
  onUntrustHook: ComposerSlashToolboxProps['onUntrustHook'];
  onSetMcpPanelMode: ComposerSlashToolboxProps['onSetMcpPanelMode'];
  onClearMcpConfigStatus: ComposerSlashToolboxProps['onClearMcpConfigStatus'];
  onSetMcpHttpName: ComposerSlashToolboxProps['onSetMcpHttpName'];
  onSetMcpHttpUrl: ComposerSlashToolboxProps['onSetMcpHttpUrl'];
  onSetMcpRawBlock: ComposerSlashToolboxProps['onSetMcpRawBlock'];
  onPrepareRawMcpBlock: ComposerSlashToolboxProps['onPrepareRawMcpBlock'];
  onSaveHttpMcp: ComposerSlashToolboxProps['onSaveHttpMcp'];
  onSaveRawMcpBlock: ComposerSlashToolboxProps['onSaveRawMcpBlock'];
  onPickPhoto: ComposerAttachmentMenuProps['onPickPhoto'];
  onPickFile: ComposerAttachmentMenuProps['onPickFile'];
  onUpdateSettings: (input: UpdateThreadSettingsInput) => void;
  onPasteShell: ComposerShellToolsPanelProps['onPaste'];
  onCopyShell: ComposerShellToolsPanelProps['onCopy'];
  onClearShell: ComposerShellToolsPanelProps['onClear'];
  onShellControl: ComposerShellToolsPanelProps['onShellControl'];
}

export function useComposerToolbarProps({
  isShellView,
  canToggleShellView,
  isMobileShell,
  shellPromptLabel,
  openMenu,
  toolbarClassName,
  iconButtonClassName,
  menuClassName,
  menuItemClassName,
  panelButtonClassName,
  chipButtonClassName,
  inlineToggleClassName,
  sendButtonBaseClassName,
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
  goalStatus,
  activeView,
  disabled,
  promptEmpty,
  model,
  agent,
  modelOptions,
  contextUsage,
  contextInspector,
  onCompact,
  onOpenHarness,
  modelPicker,
  forkAgents,
  reasoningEffort,
  supportedEfforts,
  displayedCollaborationMode,
  permissionMode = null,
  turnRunning = false,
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
  capabilities,
  slashQuery = null,
  slashActive = 0,
  shellControlState,
  onToggleView,
  onDismissPromptFocus,
  onSetOpenMenu,
  onToolboxItemClick,
  onSetSlashPanelView,
  onViewGoals,
  onUpdateGoal,
  onOpenForkTurns,
  onForkLatest,
  onForkTurn,
  onCopySkillInvokeName,
  onResetHookForm,
  onSetHooksPanelMode,
  onClearHookConfigStatus,
  onSetEditingHookTarget,
  onSetHookScope,
  onSetHookEventName,
  onSetHookMatcher,
  onSetHookCommand,
  onSetHookTimeoutSec,
  onSetHookStatusMessage,
  onSaveHook,
  onStartEditingHook,
  onTrustHook,
  onUntrustHook,
  onSetMcpPanelMode,
  onClearMcpConfigStatus,
  onSetMcpHttpName,
  onSetMcpHttpUrl,
  onSetMcpRawBlock,
  onPrepareRawMcpBlock,
  onSaveHttpMcp,
  onSaveRawMcpBlock,
  onPickPhoto,
  onPickFile,
  onUpdateSettings,
  onPasteShell,
  onCopyShell,
  onClearShell,
  onShellControl,
  sendProgress = null,
  sendUnavailable = null,
  onRunTyped,
  branch = null,
}: UseComposerToolbarPropsInput): ComposerToolbarProps {
  const slashToolboxProps: ComposerSlashToolboxProps | null = isShellView
    ? null
    : {
        open: openMenu === 'slash',
        slashPanelView,
        slashQuery,
        slashActive,
        availableToolboxItems,
        planModeAvailable: capabilities.planMode,
        forkFromTurnAvailable: capabilities.forkFromTurn,
        forkAgents,
        displayedCollaborationMode,
        settingsBusy,
        busy,
        forkBusy,
        forkError,
        forkTurnOptionsState,
        skillsState,
        goalState,
        goalHistory,
        goalBusy,
        copiedSkillName,
        hooksPanelMode,
        hooksState,
        hostConfigFilesAvailable: capabilities.hostConfigFiles,
        hookTrustAvailable: capabilities.hookTrust,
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
        mcpConfigEditing: capabilities.mcpConfigEditing,
        mcpConfigPath,
        mcpConfigError,
        mcpConfigSuccess,
        mcpConfigBusy,
        mcpHttpName,
        mcpHttpUrl,
        mcpRawBlock,
        iconButtonClassName,
        menuClassName,
        menuItemClassName,
        panelButtonClassName,
        chipButtonClassName,
        onToggle: () =>
          onSetOpenMenu((current) =>
            current === 'slash' ? null : 'slash',
          ),
        onClose: () => onSetOpenMenu(() => null),
        onToolboxItemClick,
        onRunTyped,
        onUpdateSettings,
        toolboxItemDisabled: (item) =>
          toolboxItemDisabled(item, {
            settingsBusy,
            compactBusy,
            busy: busy || (item.action === 'compact' && turnRunning),
            forkBusy,
          }),
        toolboxItemClassName: () => toolboxItemClassName(menuItemClassName),
        toolboxItemActive: (item) =>
          toolboxItemActive(item, { fastMode, goalComposeMode, goalStatus }),
        toolboxItemStatus: (item) =>
          toolboxItemStatus(item, {
            fastMode,
            compactBusy,
            goalComposeMode,
            goalStatus,
            busy: busy || (item.action === 'compact' && turnRunning),
          }),
        onSetSlashPanelView,
        onViewGoals,
        onUpdateGoal,
        onOpenForkTurns,
        onForkLatest,
        onForkTurn,
        onCopySkillInvokeName,
        onResetHookForm,
        onSetHooksPanelMode,
        onClearHookConfigStatus,
        onSetEditingHookTarget,
        onSetHookScope,
        onSetHookEventName,
        onSetHookMatcher,
        onSetHookCommand,
        onSetHookTimeoutSec,
        onSetHookStatusMessage,
        onSaveHook,
        onStartEditingHook,
        onTrustHook,
        onUntrustHook,
        onSetMcpPanelMode,
        onClearMcpConfigStatus,
        onSetMcpHttpName,
        onSetMcpHttpUrl,
        onSetMcpRawBlock,
        onPrepareRawMcpBlock,
        onSaveHttpMcp,
        onSaveRawMcpBlock,
      };

  const attachmentMenuProps: ComposerAttachmentMenuProps | null = isShellView
    ? null
    : {
        open: openMenu === 'attachments',
        iconButtonClassName,
        menuClassName,
        menuItemClassName,
        onToggle: () =>
          onSetOpenMenu((current) =>
            current === 'attachments' ? null : 'attachments',
          ),
        onClose: () => onSetOpenMenu(() => null),
        onPickPhoto,
        onPickFile,
      };

  const autoApproval = offersAutoApproval(capabilities.autoApproval, modelOptions, model);
  const permissionMenuProps: ComposerPermissionMenuProps | null = isShellView || !permissionMode
    ? null
    : {
        value: permissionMode,
        agent,
        autoApproval,
        turnRunning,
        open: openMenu === 'permission',
        busy: settingsBusy,
        iconButtonClassName,
        menuClassName,
        menuItemClassName,
        onToggle: () =>
          onSetOpenMenu((current) =>
            current === 'permission' ? null : 'permission',
          ),
        onClose: () => onSetOpenMenu(() => null),
        onChange: (mode) => onUpdateSettings(permissionSettings(mode)),
      };

  const settingsToolbarProps: ComposerSettingsToolbarProps | null = isShellView
    ? null
    : {
        openMenu,
        model,
        agent,
        modelOptions,
        contextUsage,
        contextInspector,
        onOpenHarness,
        modelPicker,
        // Native capability or the current session's advertised command enables it.
        ...(onCompact && (capabilities.compact || availableToolboxItems.some((item) => item.action === 'compact')) ? { onCompact } : {}),
        compactBusy,
        compactDisabled: busy || turnRunning || settingsBusy || disabled,
        reasoningEffort,
        supportedEfforts,
        liveModelSwitch: capabilities.liveModelSwitch ?? false,
        settingsBusy,
        goalComposeMode,
        goalBusy,
        activeView,
        disabled,
        ...(promptEmpty !== undefined ? { promptEmpty } : {}),
        fastMode,
        sendButtonLabel,
        sending: busy && activeView === 'chat',
        sendProgress,
        sendUnavailable,
        sendButtonClassName,
        modelControlsDisabled,
        effortControlsDisabled,
        effortControlTitle,
        inlineToggleClassName,
        menuItemClassName,
        sendButtonBaseClassName,
        onSetOpenMenu,
        onUpdateSettings,
        permission: permissionMode ? { value: permissionMode, autoApproval, onChange: (mode) => onUpdateSettings(permissionSettings(mode)) } : null,
      };

  const shellToolsPanelProps: ComposerShellToolsPanelProps | null =
    openMenu === 'shellTools'
      ? {
          busy,
          shellControlState,
          onPaste: onPasteShell,
          onCopy: onCopyShell,
          onClear: onClearShell,
          onShellControl,
        }
      : null;

  return {
    isShellView,
    canToggleShellView,
    isMobileShell,
    shellPromptLabel,
    openMenu,
    toolbarClassName,
    iconButtonClassName,
    slashToolboxProps,
    attachmentMenuProps,
    permissionMenuProps,
    settingsToolbarProps,
    branch: isShellView ? null : branch,
    shellToolsPanelProps,
    shellControlState,
    onToggleView,
    onDismissPromptFocus,
    onSetOpenMenu,
  };
}
