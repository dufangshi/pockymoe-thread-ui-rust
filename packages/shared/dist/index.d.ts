declare const agentBackendIds: readonly ["codex", "claude", "opencode"];
type AgentBackendIdDto = (typeof agentBackendIds)[number];
declare const defaultAgentBackendId: AgentBackendIdDto;
interface AgentBackendMetadata {
    displayName: string;
    description: string;
    defaultTransport: 'stdio' | 'sdk' | 'none';
    homeEnvVar: string;
    commandEnvVar: string;
    defaultHomeDir: string;
    defaultCommand: string;
}
declare const agentBackendMetadata: Record<AgentBackendIdDto, AgentBackendMetadata>;
declare function isAgentBackendId(value: unknown): value is AgentBackendIdDto;
declare function normalizeAgentBackendId(value: unknown): AgentBackendIdDto | null;

type ApiErrorCode = 'bad_request' | 'not_found' | 'conflict' | 'provider_goal_error' | 'forbidden' | 'goal_feature_disabled' | 'internal_error' | 'service_unavailable';
interface ApiErrorShape {
    code: ApiErrorCode;
    message: string;
    details?: Record<string, unknown>;
}
declare function truncateAutoThreadTitle(value: string): string;
interface RuntimeConfigDto {
    appName: string;
    appVersion: string;
    host: string;
    port: number;
    workspaceRoot: string;
    environment: string;
}
interface AgentRuntimeStatusDto {
    state: 'starting' | 'ready' | 'degraded' | 'stopped' | 'failed';
    transport: 'stdio' | 'sdk' | 'none';
    lastStartedAt: string | null;
    lastError: string | null;
    restartCount: number;
}
interface AgentSubscriptionUsageWindowDto {
    id: string;
    durationMinutes: number | null;
    label: string;
    usedPercent: number;
    resetsAt: string | null;
    group?: string;
    groupLabel?: string;
}
interface AgentSubscriptionUsageGroupDto {
    id: string;
    label: string;
    models: string[];
}
interface AgentSubscriptionUsageDto {
    provider: 'codex' | 'claude' | 'grok' | 'antigravity';
    authKind: 'subscription' | 'apiKey' | 'unknown';
    observedAt: string;
    stale: boolean;
    windows: AgentSubscriptionUsageWindowDto[];
    groups?: AgentSubscriptionUsageGroupDto[];
}
interface AgentProviderCapabilitiesDto {
    sessions: {
        list: boolean;
        read: boolean;
        resume: boolean;
        importLocal: boolean;
    };
    turns: {
        start: boolean;
        streamInput: boolean;
        steer: boolean;
        interrupt: boolean;
        compact: boolean;
    };
    branching: {
        fork: boolean;
        forkAt?: boolean;
        hardRollback: boolean;
        resumeAt: boolean;
        rewindFiles: boolean;
    };
    controls: {
        planMode: boolean;
        permissionRequests: boolean;
        sandboxMode: boolean;
        performanceMode: boolean;
        goals: boolean;
        /** A model or effort changed during a turn applies from its next model call; otherwise from the next turn. */
        liveModelSwitch?: boolean;
        /** The agent can review approvals itself, unless its model says otherwise. */
        autoApproval?: boolean;
    };
    management: {
        models: boolean;
        mcpStatus: boolean;
        skills: boolean;
        hooks: boolean;
        hookTrust: boolean;
        hostConfigFiles: boolean;
        providerSettings: boolean;
    };
    usage: {
        contextWindow: boolean;
        tokenUsage: boolean;
        costUsd: boolean;
    };
}
interface AgentBackendDto {
    provider: AgentBackendIdDto;
    displayName: string;
    description: string;
    enabled: boolean;
    isDefault: boolean;
    status: AgentRuntimeStatusDto;
    capabilities: AgentProviderCapabilitiesDto;
    managementSchema: AgentBackendManagementSchemaDto;
    installation: AgentBackendInstallationDto;
}
interface AgentBackendInstallationDto {
    packageName: string | null;
    installed: boolean;
    installedVersion: string | null;
    latestVersion: string | null;
    installCommand: string | null;
    updateCommand: string | null;
    busy: boolean;
    lastError: string | null;
}
interface AgentBackendConfigFileSchemaDto {
    name: string;
    label: string;
    description: string;
    roles?: Array<'runtime' | 'auth' | 'mcp' | 'hooks' | 'providerSettings'>;
}
type AgentBackendToolboxActionDto = 'fast' | 'compact' | 'goal' | 'fork' | 'skills' | 'mcp' | 'hooks' | 'prompt' | 'harness' | 'unsupported';
interface AgentBackendToolboxItemSchemaDto {
    action: AgentBackendToolboxActionDto;
    command: string;
    label: string;
    description?: string | null;
    panel?: 'fork' | 'skills' | 'mcp' | 'hooks' | null;
}
interface AgentBackendHookCommandTemplateDto {
    eventName: AgentHookEventNameDto;
    command: string;
}
interface AgentBackendManagementSchemaDto {
    hostConfigFiles: AgentBackendConfigFileSchemaDto[];
    toolboxItems: AgentBackendToolboxItemSchemaDto[];
    hookCommandTemplates: AgentBackendHookCommandTemplateDto[];
    providerConfigFormat: 'toml' | 'json' | 'none';
    mcpConfigFormat: 'codex-toml' | 'claude-json' | 'none';
    configArchives: boolean;
    buildRestart: boolean;
}
interface ModelOptionDto {
    upstream?: {
        id: string;
        kind: 'oauth' | 'device' | 'connection' | 'group';
        name?: string | null;
    };
    id: string;
    model: string;
    displayName: string;
    description: string;
    isDefault: boolean;
    hidden: boolean;
    supportsPerformanceMode?: boolean;
    supportedReasoningEfforts: ReasoningEffortOptionDto[];
    defaultReasoningEffort: ReasoningEffortDto | null;
    /** Input modalities accepted by the model (`text`, `image`, `audio`, `pdf`); absent means unknown. */
    input?: string[];
    /** Whether the agent reviews approvals itself with this model; absent means it does not depend on the model. */
    autoApproval?: boolean;
}
interface VersionDto {
    name: string;
    version: string;
}
interface HealthDto {
    status: 'ok';
    timestamp: string;
}
type ProviderHostFileNameDto = string;
interface ProviderHostFileDto {
    name: ProviderHostFileNameDto;
    path: string;
    exists: boolean;
    content: string;
}
interface UpdateProviderHostFileInput {
    content: string;
}
interface ProviderHostConfigArchiveFileDto {
    name: ProviderHostFileNameDto;
    exists: boolean;
}
interface ProviderHostConfigArchiveDto {
    id: string;
    label: string;
    createdAt: string;
    updatedAt: string;
    files: Record<string, ProviderHostConfigArchiveFileDto>;
}
interface CreateProviderHostConfigArchiveInput {
    label?: string;
}
interface RenameProviderHostConfigArchiveInput {
    label: string;
}
interface ApplyProviderHostConfigArchiveResultDto {
    archive: ProviderHostConfigArchiveDto;
    status: AgentRuntimeStatusDto;
}
interface WorkspaceDto {
    id: string;
    hostId: string;
    label: string;
    absPath: string;
    isFavorite: boolean;
    createdAt: string;
    lastOpenedAt: string | null;
}
interface CreateWorkspaceFromPathInput {
    absPath: string;
    label?: string;
}
interface CreateWorkspaceFromGitInput {
    gitUrl: string;
    label?: string;
}
type CreateWorkspaceInput = CreateWorkspaceFromPathInput | CreateWorkspaceFromGitInput;
interface WorkspaceSettingsDto {
    workspaceRoot: string;
    devHome: string;
    defaultBackend: AgentBackendIdDto;
}
interface UpdateWorkspaceSettingsInput {
    devHome: string;
    defaultBackend?: AgentBackendIdDto;
}
interface UpdateWorkspaceInput {
    label: string;
}
type ThreadSourceDto = 'supervisor' | 'local_codex_import';
interface UpdateWorkspaceFavoriteInput {
    isFavorite: boolean;
}
interface WorkspaceTreeNodeDto {
    name: string;
    absPath: string;
    kind: 'file' | 'directory';
    hasChildren: boolean;
    isHidden: boolean;
}
interface WorkspaceTreeDto {
    rootPath: string;
    currentPath: string;
    nodes: WorkspaceTreeNodeDto[];
}
/** `auto`: the agent's own reviewer answers approvals (docs/auto-approval.md). */
type ApprovalMode = 'yolo' | 'guarded' | 'auto';
type ReasoningEffortDto = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'persistent' | (string & {});
type CollaborationModeDto = 'default' | 'plan';
type SandboxModeDto = 'read-only' | 'workspace-write' | 'danger-full-access';
interface ReasoningEffortOptionDto {
    reasoningEffort: ReasoningEffortDto;
    description: string;
}
type ThreadStatusDto = 'recovering' | 'idle' | 'running' | 'interrupted' | 'failed' | 'not_loaded' | 'system_error';
type ContextInspectionKindDto = 'used' | 'free' | 'buffer' | 'deferred';
type ContextInspectionPrecisionDto = 'reported' | 'estimated';
interface ContextInspectionCategoryDto {
    id: string;
    label?: string | null;
    kind: ContextInspectionKindDto;
    tokens: number;
    precision?: ContextInspectionPrecisionDto | null;
    /** How many request items the category holds, where the collector counts them. */
    count?: number | null;
}
interface ContextInspectionGroupItemDto {
    name: string;
    tokens: number;
    path?: string | null;
    source?: string | null;
    loaded?: boolean | null;
}
interface ContextInspectionGroupDto {
    id: string;
    label?: string | null;
    items: ContextInspectionGroupItemDto[];
}
/** What a thread's context window holds, by category. Deferred categories are
    outside the window and never part of `usedTokens`. */
interface ContextInspectionSnapshotDto {
    provider: 'codex' | 'claude' | 'deepseek';
    model?: string | null;
    source: 'claudeSummary' | 'claudeFull' | 'codexTrace' | 'dshProjection';
    precision: ContextInspectionPrecisionDto;
    usedTokens: number;
    windowTokens: number;
    updatedAt: string;
    stale?: boolean | null;
    /** Local category estimates can differ from native occupancy. */
    compositionTokens?: number | null;
    attributionDeltaTokens?: number | null;
    asOfSeq?: number | null;
    route?: {
        provider: string;
        model: string;
    } | null;
    autoCompactThreshold?: number | null;
    autoCompactEnabled?: boolean | null;
    categories: ContextInspectionCategoryDto[];
    groups?: ContextInspectionGroupDto[] | null;
    turnId?: string | null;
    requestId?: string | null;
}
/** One model request of a thread: what it read and wrote, how long the model
    and the tools before it took, and what the context consisted of when context
    inspection described it. */
interface ThreadContextStepDto {
    seq: number;
    turnId: string;
    /** The turn's place in the thread, from 1; null once the turn is gone. */
    turn: number | null;
    /** The request's place in its turn, from 1. */
    step: number;
    at: string;
    model?: string | null;
    /** Everything the request read, cached part included. */
    inputTokens: number;
    cachedInputTokens: number;
    cacheWriteInputTokens: number;
    outputTokens: number;
    reasoningOutputTokens: number;
    /** Since the step before (or the turn's start): the model's time, and the
        tools and waits that came first. */
    modelMs: number;
    toolMs: number;
    usedTokens?: number | null;
    windowTokens?: number | null;
    source?: ContextInspectionSnapshotDto['source'] | null;
    /** Category id to tokens; absent when nothing described this request. */
    categories?: Record<string, number> | null;
    counts?: Record<string, number> | null;
}
/** The thread's own totals over the turns that ran in it. */
interface ThreadContextTotalsDto {
    usageTurns: number;
    inputTokens: number;
    cachedInputTokens: number;
    cacheWriteInputTokens: number;
    outputTokens: number;
    reasoningOutputTokens: number;
    modelTimeMs: number;
    wallTimeMs: number;
    outputTimeMs: number;
    timedOutputTokens: number;
}
interface ThreadContextStepsDto {
    steps: ThreadContextStepDto[];
    turnCount: number;
    totals: ThreadContextTotalsDto;
}
type ContextInspectionDetailDto = 'summary' | 'full';
interface ThreadContextInspectionDto {
    enabled: boolean;
    supported: boolean;
    availability: 'available' | 'disabled' | 'unavailable';
    snapshot: ContextInspectionSnapshotDto | null;
    reason?: string | null;
}
interface ContextInspectionSettingsDto {
    enabled: boolean;
}
interface ThreadContextUsageDto {
    availability: 'available' | 'unavailable';
    remainingPercent: number | null;
    tokensInContextWindow: number | null;
    modelContextWindow: number | null;
    updatedAt: string | null;
    /** Present while detailed context analysis is on and a request was analyzed. */
    details?: ContextInspectionSnapshotDto | null;
}
/** How a Codex or Claude thread talks to its harness: the native protocol or the ACP adapter. */
type HarnessProtocolDto = 'native' | 'acp';
interface ThreadDto {
    id: string;
    workspaceId: string;
    provider: AgentBackendIdDto;
    agentId?: string | null;
    /** `native` or `acp` for an agent with a native runtime (Codex, Claude); absent otherwise. */
    harnessProtocol?: HarnessProtocolDto;
    providerSessionId: string | null;
    source: ThreadSourceDto;
    title: string;
    model: string | null;
    reasoningEffort: ReasoningEffortDto | null;
    fastMode?: boolean;
    collaborationMode: CollaborationModeDto;
    approvalMode: ApprovalMode;
    sandboxMode?: SandboxModeDto | null;
    status: ThreadStatusDto;
    summaryText: string | null;
    lastError: string | null;
    activeTurnId: string | null;
    isLoaded: boolean;
    isPinned: boolean;
    createdAt: string;
    updatedAt: string;
    lastTurnStartedAt: string | null;
    lastTurnCompletedAt: string | null;
    contextUsage?: ThreadContextUsageDto;
    /** Immediate creator. Absent when a person started this thread. */
    parentThreadId?: string | null;
    /** Top-level ancestor; every thread in one delegation chain shares it. */
    rootThreadId?: string | null;
    /** Set in lists while the thread waits for an approval or an answer. */
    pendingRequest?: ThreadPendingRequestDto | null;
}
interface ThreadPeerWorkDto {
    taskTurnId: string;
    messages: Array<{
        id: string;
        fromThreadId?: string | null;
        fromDeviceId?: string | null;
        name?: string | null;
        kind: 'question' | 'result';
        subject?: string | null;
        text?: string | null;
        createdAt?: string | null;
    }>;
}
/** Who sent a prompt when it was not the device owner, as the device recorded it. */
interface MessageSenderDto {
    /** The sender's relay account ID. */
    userId: string;
    /** The account name the owner shared with, when the device knows it. */
    name?: string | null;
}
interface ThreadHistoryItemDto {
    /** An answer the timeline places among a turn's items (`kind: 'answeredRequest'`); never sent by a device. */
    answeredRequest?: ThreadAnsweredRequestDto;
    afterTurnId?: string | null;
    autoReview?: AutoReviewDto | null;
    harnessSwitch?: {
        fromAgentId?: string;
        fromModel?: string;
        fromHarnessProtocol?: HarnessProtocolDto;
        agentId?: string;
        model?: string;
        harnessProtocol?: HarnessProtocolDto;
        turns: number;
    };
    /** Set when storage cleanup removed this command's output or this edit's diff. */
    outputPrunedAt?: string | null;
    outputPrunedBytes?: number | null;
    /** Set when storage cleanup shortened or removed this command's text. */
    textPruned?: 'truncated' | 'removed' | null;
    polishedReply?: PolishedReplyDto | null;
    peerWork?: ThreadPeerWorkDto | null;
    /** Set on prompts that someone other than the device owner sent. */
    sender?: MessageSenderDto | null;
    id: string;
    kind: 'harnessSwitch' | 'answeredRequest' | 'userMessage' | 'agentMessage' | 'artifact' | 'image' | 'plan' | 'contextCompaction' | 'reasoning' | 'commandExecution' | 'webSearch' | 'fileRead' | 'fileChange' | 'hook' | 'agentToolCall' | 'skillToolCall' | 'toolCall' | 'other';
    text: string;
    previewText?: string;
    detailText?: string | null;
    hasDeferredDetail?: boolean | null;
    updatedAt?: string | null;
    sequence?: number | null;
    transcriptOrder?: number | null;
    sourceTurnId?: string | null;
    origin?: string | null;
    /** Set on what a native sub-agent did: the tool call that started it. */
    parentToolCallId?: string | null;
    /** A harness notice's level (`origin: 'sessionNotice'`). */
    severity?: 'info' | 'warning' | 'error' | null;
    taskStatus?: string | null;
    taskId?: string | null;
    waitingStartedAt?: string | null;
    awakenedAt?: string | null;
    backgroundTaskCount?: number | null;
    responsePhase?: 'commentary' | 'final' | null;
    createdAt?: string | null;
    status?: string | null;
    assetPath?: string | null;
    changedFiles?: number | null;
    addedLines?: number | null;
    removedLines?: number | null;
    hookEventName?: string | null;
    hookEventLabel?: string | null;
    hookHandlerType?: string | null;
    hookScope?: string | null;
    hookSource?: string | null;
    hookSourcePath?: string | null;
    hookStatusMessage?: string | null;
    hookOutputEntries?: Array<{
        kind: string;
        text: string;
    }> | null;
    artifact?: ThreadArtifactDto | null;
}
interface PolishedReplyDto {
    text: string;
    preset: string;
    language: string;
    model: string;
    sourceHash: string;
    createdAt: string;
}
interface ThreadHistoryItemDetailDto {
    id: string;
    kind: ThreadHistoryItemDto['kind'];
    title: string;
    text: string;
}
interface ThreadArtifactDto {
    id: string;
    pluginId: string;
    type: string;
    title: string;
    summaryText?: string | null;
    payload: unknown;
    assets?: Array<{
        id: string;
        mediaType: string;
        url: string;
        name?: string | null;
    }> | null;
    sourceTurnId?: string | null;
    sourceItemId?: string | null;
    createdAt: string;
}
interface PluginArtifactTypeDto {
    type: string;
    title: string;
    fileExtensions?: string[];
}
interface PluginThreadPanelDto {
    id: string;
    label: string;
    kind?: 'artifact' | 'terminal' | string;
    artifactTypes: string[];
}
interface PluginModelHintDto {
    id: string;
    text: string;
}
interface PluginMcpServerDto {
    id: string;
    name: string;
    command: string;
    args?: string[];
    env?: Record<string, string>;
}
interface PluginInstallDto {
    source: string;
    ref?: string | null;
    commit?: string;
    installedAt?: string;
    updatedAt?: string;
}
/** `status` output of an installed plugin, rendered read-only in its settings. */
interface PluginStatusItemDto {
    label: string;
    status: 'ok' | 'needs_reauth' | 'transient' | 'notConfigured' | string;
    statusText?: string;
    detail?: string;
}
interface PluginStatusDto {
    summary?: string;
    sections?: {
        title: string;
        items: PluginStatusItemDto[];
    }[];
}
interface PluginRunDto {
    id: string;
    action: string;
    trigger: string;
    state: 'completed' | 'failed' | string;
    startedAt: string;
    completedAt?: string;
    error?: string | null;
}
interface PluginWebPanelDto {
    id: string;
    label: string;
    /** One of the Web's panel icons (`code`); others show a generic one. */
    icon: string;
}
type PluginServiceState = 'notInstalled' | 'installing' | 'stopped' | 'running' | 'error';
interface PluginServiceDto {
    state: PluginServiceState;
    error?: string | null;
    version?: string;
    installed?: boolean;
}
interface PluginCapabilitiesDto {
    actions?: string[];
    artifactTypes: PluginArtifactTypeDto[];
    timelineRenderers: string[];
    threadPanels: PluginThreadPanelDto[];
    modelHints?: PluginModelHintDto[];
    mcpServers?: PluginMcpServerDto[];
    /** Installed plugins: what Pockymoe hands the process (see docs/external-plugins.md). */
    permissions?: string[];
    /** Installed plugins: where the code came from. */
    install?: PluginInstallDto | null;
    actionDetails?: {
        name: string;
        description?: string;
        timeoutSeconds?: number;
    }[];
    /** A plugin's local web pages, shown in a thread's dock (docs/builtin-plugins.md#web-panels). */
    webPanels?: PluginWebPanelDto[];
    /** Built-in plugins: device-scope actions (owner only). */
    deviceActions?: string[];
    /** A plugin that runs a local service: its install and run state. */
    service?: PluginServiceDto;
    schedules?: {
        action: string;
        everySeconds: number;
    }[];
    frontend?: {
        entry?: string;
        style?: string;
    };
    backend?: {
        entry?: string;
    };
}
interface PluginManifestDto {
    id: string;
    name: string;
    version: string;
    description: string;
    remoteCodex: string;
    capabilities: PluginCapabilitiesDto;
}
interface PluginDto extends PluginManifestDto {
    enabled: boolean;
    source?: 'builtin' | 'imported' | 'external' | null;
    available?: boolean;
    unavailableReasonCode?: string | null;
    unavailableReason?: string | null;
    /** Whether a conversation that follows the device has it on (absent from older Supervisors). */
    defaultEnabled?: boolean;
}
interface UpdatePluginInput {
    enabled?: boolean;
    /** Whether conversations that follow the device have the plugin on. */
    defaultEnabled?: boolean;
}
interface ImportPluginInput {
    manifest?: unknown;
    manifestJson?: string;
    enabled?: boolean;
}
interface ThreadTurnTokenBreakdownDto {
    totalTokens: number;
    inputTokens: number;
    cachedInputTokens: number;
    cacheWriteInputTokens?: number;
    /** One-hour subset of cacheWriteInputTokens. */
    cacheWriteOneHourInputTokens?: number;
    outputTokens: number;
    reasoningOutputTokens: number;
}
interface ThreadTurnTokenUsageDto {
    total: ThreadTurnTokenBreakdownDto;
    last: ThreadTurnTokenBreakdownDto;
    modelContextWindow: number | null;
    /** The models the turn's own agent called, in order; consecutive calls to
        one model form a run, so a switch mid-turn shows as a second run. */
    models?: {
        model: string;
        calls: number;
    }[];
    generationSpeed?: {
        outputTokens: number;
        /** Output tokens generated by sub-agents billed to this turn, excluded from parent speed. */
        subagentOutputTokens?: number;
        llmTimeMs: number;
        averageTokensPerSecond: number | null;
        recentTokensPerSecond: number | null;
        windowSeconds: number;
        active: boolean;
        state: 'llm' | 'tool';
        measurement: 'usageIntervals';
        outputTimeMs?: number;
        averageOutputTokensPerSecond?: number | null;
        latestOutputTokensPerSecond?: number | null;
        latestOutputTimeMs?: number;
        latestOutputMeasuredAt?: string | null;
        /** How the split below was measured. Snapshots older than
            `parentStreamedRequests` are shown as combined speed only. */
        splitMethod?: 'streamedRequests' | 'parentStreamedRequests';
        /** Whether the harness reported per-request usage or only a whole-turn total. */
        usageScope?: 'request' | 'turn' | null;
        /** Model requests that produced output in the turn, streamed or not. */
        llmRequests?: number;
        /** Per model request that visibly streamed: the average wait for its first
            output, including queueing, prefill and thinking that does not stream. */
        firstTokenMs?: number | null;
        firstTokenRequests?: number;
        /** Requests whose reply arrived in one piece, left out of the split. */
        burstRequests?: number;
        /** Uncached input prefilled before the first output, and the cached rest. */
        prefillTokens?: number;
        prefillCachedTokens?: number;
        prefillTokensPerSecond?: number | null;
        /** Each request's own answer tokens (reasoning left out), over the time its
            answer streamed. */
        decodeTokens?: number;
        decodeMs?: number;
        decodeTokensPerSecond?: number | null;
        updatedAt: string;
    } | null;
}
type ThreadTurnPricingTierDto = 'standard' | 'fast';
interface ThreadTurnPriceEstimateDto {
    pricingModelKey: string;
    pricingTierKey: ThreadTurnPricingTierDto;
    currency: 'USD';
    inputUsd: number;
    cachedInputUsd: number;
    cacheWriteInputUsd?: number;
    outputUsd: number;
    totalUsd: number;
}
interface ThreadTurnDto {
    /** What people answered to the agent's requests in this turn, oldest first. */
    answeredRequests?: ThreadAnsweredRequestDto[];
    provider?: string | null;
    agentId?: string | null;
    id: string;
    startedAt: string | null;
    completedAt?: string | null;
    status: 'completed' | 'interrupted' | 'failed' | 'inProgress' | 'recovering';
    error: string | null;
    model?: string | null;
    reasoningEffort?: ReasoningEffortDto | null;
    reasoningEffortAvailable?: boolean | null;
    tokenUsage?: ThreadTurnTokenUsageDto | null;
    priceEstimate?: ThreadTurnPriceEstimateDto | null;
    hasDeferredItems?: boolean | null;
    deferredItemCount?: number | null;
    /** Earlier non-user items omitted when loaded with `?tail=N`; loadable on demand. */
    earlierItemCount?: number | null;
    /** Operation counts of a summarized turn; present only with deferred items. */
    activity?: ThreadTurnActivityDto | null;
    items: ThreadHistoryItemDto[];
}
interface ThreadTurnActivityDto {
    commands?: number;
    fileChanges?: number;
    changedFiles?: number;
    addedLines?: number;
    removedLines?: number;
    reads?: number;
    searches?: number;
    tools?: number;
    agents?: number;
    reasoning?: number;
    failed?: number;
    /** Distinct changed paths. */
    fileCount?: number;
    /** Up to forty changed files, with the latest edit's item id. */
    files?: ThreadTurnChangedFileDto[];
    /** The same counts per stretch of operations, keyed by the conversation item after it. */
    segments?: ThreadTurnActivitySegmentDto[];
}
type ThreadTurnActivitySegmentDto = Omit<ThreadTurnActivityDto, 'files' | 'segments' | 'fileCount'> & {
    before: string | null;
    startedAt?: string;
    endedAt?: string;
};
interface ThreadTurnChangedFileDto {
    path: string;
    itemId: string;
    addedLines?: number;
    removedLines?: number;
}
interface ThreadActionQuestionOptionDto {
    label: string;
    description: string;
}
interface ThreadActionQuestionDto {
    id: string;
    header: string;
    question: string;
    multiSelect?: boolean;
    isOther: boolean;
    isSecret: boolean;
    /** A tool's form can leave this one open. */
    optional?: boolean;
    options: ThreadActionQuestionOptionDto[] | null;
}
interface ThreadActionRequestDto {
    id: string;
    kind: 'requestUserInput' | 'permissionRequest' | 'planDecision';
    title: string;
    description: string | null;
    turnId: string | null;
    itemId: string | null;
    createdAt: string;
    questions: ThreadActionQuestionDto[];
    /** A refusal can carry words for the agent. Absent on older devices. */
    acceptsMessage?: boolean;
    operation?: ThreadRequestOperationDto | null;
}
/** What a running thread waits for a person about, in one line for lists: the
    first request of `count`. Older devices send no `id` or `subject`. */
interface ThreadPendingRequestDto {
    count: number;
    kind: ThreadActionRequestDto['kind'];
    createdAt: string;
    id?: string | null;
    operation?: ThreadRequestOperationDto | null;
    subject?: string | null;
    /** `subject` is not all of it: decide in the thread. */
    truncated?: boolean;
}
/** What a request asks to do, where its source says so. */
type ThreadRequestOperationDto = 'command' | 'edit' | 'read' | 'network' | 'plan' | 'tool';
interface ThreadRequestAnswerDto {
    question: string;
    answers: string[];
    /** The answer was a secret: only that there was one is kept. */
    secret?: boolean;
}
/** What a person answered to an approval or a question, kept with its turn. */
interface ThreadAnsweredRequestDto {
    id: string;
    /** The timeline item the request was about. */
    itemId?: string | null;
    kind: ThreadActionRequestDto['kind'];
    operation?: ThreadRequestOperationDto | null;
    /** `dismissed`: questions left unanswered. */
    outcome: 'allowed' | 'denied' | 'answered' | 'dismissed';
    /** The command, file, tool or question that was decided on. */
    subject: string;
    /** The option that was chosen, in the harness's words. */
    option?: string | null;
    /** The words that went with a refusal. */
    message?: string | null;
    answers?: ThreadRequestAnswerDto[];
    createdAt: string;
    /** Set when someone other than the device owner answered. */
    sender?: MessageSenderDto | null;
}
interface ThreadActivityNoteDto {
    id: string;
    kind: 'fastMode' | 'goal' | 'forkCreated' | 'forkSource';
    createdAt: string;
    text?: string;
    anchorTurnId?: string | null;
    linkedThreadId?: string;
    linkedThreadTitle?: string | null;
    turnIndex?: number | null;
}
type AgentSkillScopeDto = 'user' | 'repo' | 'system' | 'admin';
interface AgentSkillInterfaceDto {
    displayName?: string;
    shortDescription?: string;
    brandColor?: string;
    defaultPrompt?: string;
}
interface AgentSkillDto {
    name: string;
    description: string;
    shortDescription?: string;
    interface?: AgentSkillInterfaceDto;
    path: string;
    scope: AgentSkillScopeDto;
    enabled: boolean;
}
interface AgentSkillErrorDto {
    path: string;
    message: string;
}
interface ThreadSkillsDto {
    cwd: string;
    skills: AgentSkillDto[];
    errors: AgentSkillErrorDto[];
}
type AgentMcpAuthStatusDto = 'unsupported' | 'notLoggedIn' | 'bearerToken' | 'oAuth';
interface AgentMcpToolDto {
    name: string;
    title: string | null;
    description: string | null;
}
/** A server's live state, when the harness reports it (native Claude). */
type AgentMcpServerStatusDto = 'connected' | 'failed' | 'needsAuth' | 'pending' | 'disabled';
interface AgentMcpServerDto {
    name: string;
    authStatus: AgentMcpAuthStatusDto;
    status?: AgentMcpServerStatusDto;
    error?: string | null;
    tools: AgentMcpToolDto[];
    /** Null when the harness does not count them. */
    resourceCount: number | null;
    resourceTemplateCount: number | null;
}
interface ThreadMcpServersDto {
    servers: AgentMcpServerDto[];
}
type AgentHookEventNameDto = 'preToolUse' | 'permissionRequest' | 'postToolUse' | 'preCompact' | 'postCompact' | 'sessionStart' | 'userPromptSubmit' | 'stop';
type AgentHookHandlerTypeDto = 'command' | 'prompt' | 'agent';
type AgentHookSourceDto = 'system' | 'user' | 'project' | 'mdm' | 'sessionFlags' | 'plugin' | 'cloudRequirements' | 'legacyManagedConfigFile' | 'legacyManagedConfigMdm' | 'unknown';
type AgentHookTrustStatusDto = 'managed' | 'untrusted' | 'trusted' | 'modified';
interface AgentHookDto {
    key: string;
    eventName: AgentHookEventNameDto;
    handlerType: AgentHookHandlerTypeDto;
    matcher: string | null;
    command: string | null;
    timeoutSec: number;
    statusMessage: string | null;
    sourcePath: string;
    source: AgentHookSourceDto;
    pluginId: string | null;
    displayOrder: number;
    enabled: boolean;
    isManaged: boolean;
    currentHash: string;
    trustStatus: AgentHookTrustStatusDto;
}
interface AgentHookErrorDto {
    path: string;
    message: string;
}
interface ThreadHooksDto {
    cwd: string;
    hooks: AgentHookDto[];
    warnings: string[];
    errors: AgentHookErrorDto[];
    globalHooksPath: string;
    projectHooksPath: string;
}
interface CreateThreadHookInput {
    scope: 'global' | 'project';
    eventName: AgentHookEventNameDto;
    matcher?: string | null;
    command: string;
    timeoutSec?: number | null;
    statusMessage?: string | null;
}
interface ThreadHookTargetInput {
    scope: 'global' | 'project';
    eventName: AgentHookEventNameDto;
    matcher?: string | null;
    command: string;
    timeoutSec?: number | null;
    statusMessage?: string | null;
}
interface UpdateThreadHookInput extends CreateThreadHookInput {
    target: ThreadHookTargetInput;
}
interface TrustThreadHookInput {
    key: string;
    currentHash: string;
}
interface UntrustThreadHookInput {
    key: string;
}
type ThreadGoalStatusDto = 'active' | 'paused' | 'budgetLimited' | 'complete' | 'terminated';
interface ThreadGoalDto {
    threadId: string;
    localGoalId?: string | null;
    objective: string;
    status: ThreadGoalStatusDto;
    tokenBudget: number | null;
    tokensUsed: number;
    timeUsedSeconds: number;
    createdAt: string;
    updatedAt: string;
    completedAt?: string | null;
}
interface UpdateThreadGoalInput {
    objective?: string | null;
    status?: ThreadGoalStatusDto | null;
    tokenBudget?: number | null;
}
interface ThreadLivePlanDto {
    turnId: string;
    explanation: string | null;
    plan: Array<{
        step: string;
        status: string;
    }>;
    updatedAt: string;
}
interface ThreadPendingSteerDto {
    id: string;
    clientRequestId: string | null;
    turnId: string;
    prompt: string;
    /** `paused` waits for the person: the task before it did not finish. */
    delivery: "steer" | "continuation" | "paused";
    createdAt: string;
    /** Set when someone other than the device owner sent it. */
    sender?: MessageSenderDto | null;
    /** Why a paused message waits. */
    pausedReason?: "stopped" | "failed" | "limit" | "interrupted" | null;
}
/** The latest turn ended because the account's allowance ran out. */
interface ThreadUsageLimitDto {
    turnId: string;
    at: string;
    /** When it comes back, if the harness or the account says. */
    resetsAt: string | null;
    /** Continue the task once it is back. */
    resume: boolean;
}
/** A `thread wait --wake` (`kind: "threads"`) or `inbox wait --wake` (`kind: "mail"`)
    registration that has not fired yet. Older Supervisors omit `kind`; a mail wake
    repeats its local senders in `members` for clients that predate it. */
interface ThreadPendingWakeDto {
    id: string;
    createdAt: string | null;
    members: Array<{
        threadId: string;
        name: string | null;
        status: string | null;
    }>;
    kind?: string;
    mail?: {
        /** Empty: mail from anyone. */
        from: Array<{
            threadId: string;
            name: string | null;
            status: string | null;
        }>;
        kinds: string[];
        inReplyTo?: string | null;
    } | null;
}
interface ThreadSubagentDto {
    id: string;
    name: string | null;
    status: string;
    startedAt: string | null;
    completedAt: string | null;
    parentToolCallId: string | null;
    isBackground?: boolean;
}
interface ThreadLiveItemsDto {
    turnId: string;
    items: ThreadHistoryItemDto[];
    updatedAt: string;
}
interface ThreadDetailDto {
    harnessSwitches?: ThreadHistoryItemDto[];
    thread: ThreadDto;
    workspace: WorkspaceDto;
    workspacePathStatus: 'present' | 'missing';
    turns: ThreadTurnDto[];
    totalTurnCount?: number;
    pendingRequests: ThreadActionRequestDto[];
    pendingSteers: ThreadPendingSteerDto[];
    activeSubagents?: ThreadSubagentDto[];
    /** Delegate wakes this thread registered; absent from older devices. */
    pendingWakes?: ThreadPendingWakeDto[];
    usageLimit?: ThreadUsageLimitDto | null;
    activityNotes?: ThreadActivityNoteDto[];
    goal?: ThreadGoalDto | null;
    goalHistory?: ThreadGoalDto[];
    livePlan?: ThreadLivePlanDto | null;
    liveItems?: ThreadLiveItemsDto | null;
}
interface ThreadExportTurnOptionDto {
    turnId: string;
    turnNumber: number;
    startedAt: string | null;
    status: ThreadTurnDto['status'];
    userPromptPreview: string;
}
interface ThreadExportTurnOptionsDto {
    turns: ThreadExportTurnOptionDto[];
    totalTurnCount: number;
}
/** `GET /api/threads/{id}/summary?view=glance`: what a thread list says beyond the row. */
interface ThreadGlanceDto {
    model: string | null;
    reasoningEffort: string | null;
    /** The branch checked out where the thread works. */
    branch?: string;
    /** The end of the newest answer. */
    answer?: string;
    /** The file changes of the newest turn that has any. */
    changes?: {
        changedFiles: number;
        addedLines: number;
        removedLines: number;
    };
}
/** One user message of a turn, by its first words (`export-turns?view=outline`). */
interface ThreadOutlinePromptDto {
    /** Null from a device that names only the turn. */
    itemId: string | null;
    text: string;
    createdAt: string | null;
    origin?: string | null;
}
/** A turn of a conversation's outline: what was asked in it, loaded or not. */
interface ThreadOutlineTurnDto {
    turnId: string;
    turnNumber: number;
    startedAt: string | null;
    status: ThreadTurnDto['status'];
    prompts: ThreadOutlinePromptDto[];
}
interface ThreadTurnOutlineDto {
    turns: ThreadOutlineTurnDto[];
    totalTurnCount: number;
}
type ThreadExportPdfModeDto = 'latest' | 'selected';
type ThreadExportPdfProfileDto = 'review' | 'technical';
type ThreadExportFormatDto = 'html';
interface ExportThreadTranscriptInput {
    format?: ThreadExportFormatDto;
    mode: ThreadExportPdfModeDto;
    limit?: number;
    turnIds?: string[];
    profile?: ThreadExportPdfProfileDto;
    options?: {
        includeTokenAndPrice?: boolean;
        includeCommandOutput?: boolean;
        includeAbsolutePaths?: boolean;
    };
}
interface ThreadForkTurnOptionDto {
    turnId: string;
    turnIndex: number;
    startedAt: string | null;
    status: ThreadTurnDto['status'];
}
interface ForkThreadInput {
    mode: 'latest' | 'turn';
    turnId?: string;
}
interface ThreadForkResultDto {
    thread: ThreadDetailDto;
    sourceThreadId: string;
    sourceTurnId: string | null;
    sourceTurnIndex: number | null;
}
type ShellStatusDto = 'not_created' | 'creating' | 'running' | 'attached' | 'detached' | 'exited' | 'not_found' | 'workspace_missing';
interface ShellDiagnosticsDto {
    /** Total raw bytes read by the Supervisor from the PTY master since spawn. */
    ptyBytesRead: number;
    /** Total non-empty UTF-8 output chunks published by the Supervisor. */
    ptyChunksRead: number;
    /** Current replay buffer size in bytes (capped at 256 KiB). */
    replayBytes: number;
    /** Whether older output has been trimmed from the replay buffer. */
    replayTrimmed: boolean;
    /** Total output chunks skipped across lagged WebSocket viewers before resync. */
    laggedChunks: number;
}
interface ShellSessionDto {
    id: string;
    threadId: string;
    workspaceId: string;
    label: string | null;
    tmuxSessionName: string;
    backend: 'pty' | 'tmux' | string;
    cwd: string;
    status: Exclude<ShellStatusDto, 'not_created' | 'workspace_missing'>;
    attachedViewerId: string | null;
    createdAt: string;
    updatedAt: string;
    lastActivityAt: string | null;
    cols?: number;
    rows?: number;
    commandRunning?: boolean | null;
    diagnostics?: ShellDiagnosticsDto;
}
interface ThreadShellStateDto {
    threadId: string;
    workspaceId: string;
    workspacePathStatus: 'present' | 'missing';
    state: ShellStatusDto;
    shell: ShellSessionDto | null;
    shells: ShellSessionDto[];
    activeShellId: string | null;
}
interface ShellCreateInput {
    cols?: number;
    rows?: number;
    label?: string;
}
interface UpdateShellInput {
    label?: string | null;
}
interface ShellAttachInput {
    cols: number;
    rows: number;
}
interface ShellDetachInput {
    viewerId: string;
}
interface ShellInputInput {
    viewerId: string;
    data: string;
}
interface ShellResizeInput {
    viewerId: string;
    cols: number;
    rows: number;
}
interface CreateThreadInput {
    workspaceId: string;
    title?: string;
    provider?: AgentBackendIdDto;
    model: string;
    approvalMode: ApprovalMode;
}
interface UpdateThreadSettingsInput {
    model?: string;
    reasoningEffort?: ReasoningEffortDto | null;
    fastMode?: boolean;
    collaborationMode?: CollaborationModeDto;
    sandboxMode?: SandboxModeDto | null;
    /** Without it the Supervisor derives the approval mode from `sandboxMode`. */
    approvalMode?: ApprovalMode;
}
/** What an agent's automatic review said about one operation. */
interface AutoReviewDto {
    /** `unchecked`: the review ended without a verdict. */
    status: 'approved' | 'denied' | 'unchecked';
    reason?: string;
    /** The agent's own word for it. */
    risk?: string;
    /** The request to answer to allow it after all; only with `allow`. */
    requestId?: string;
    /** For the Supervisor. */
    allow?: unknown;
}
interface UpdateThreadInput {
    title: string;
}
interface ImportThreadInput {
    sessionId: string;
}
interface SendThreadPromptInput {
    prompt: string;
    clientRequestId?: string;
    model?: string;
    reasoningEffort?: ReasoningEffortDto | null;
    collaborationMode?: CollaborationModeDto;
    sandboxMode?: SandboxModeDto | null;
}
type PromptAttachmentKindDto = 'photo' | 'file';
interface PromptAttachmentManifestEntryDto {
    clientId: string;
    kind: PromptAttachmentKindDto;
    originalName: string;
    placeholder: string;
}
interface InterruptTurnInput {
    turnId?: string;
}
interface ResumeThreadInput {
    model?: string;
    sandboxMode?: SandboxModeDto | null;
}
interface ThreadActionRequestAnswerDto {
    answers: string[];
}
/**
 * The reply to a pending request: the chosen answers, or a bare allow/deny for
 * a request that offers no choices (the Supervisor then picks the source's own
 * first allow or reject option, or declines a question).
 */
type RespondThreadActionRequestInput = {
    answers: Record<string, ThreadActionRequestAnswerDto>;
    allow?: undefined;
}
/** `message` goes with a refusal: the agent reads it as the person's next message. */
 | {
    allow: boolean;
    answers?: undefined;
    message?: string;
};
interface ThreadEventPayloadMap {
    'thread.updated': {
        status?: ThreadStatusDto | string | null;
        title?: string | null;
        reason?: string;
        /** The agent no longer reviews approvals itself, so the thread asks first. */
        autoApprovalUnavailable?: boolean;
        turnId?: string;
        model?: string | null;
        reasoningEffort?: ReasoningEffortDto | string | null;
        fastMode?: boolean;
        collaborationMode?: CollaborationModeDto | string | null;
        sandboxMode?: SandboxModeDto | string | null;
    };
    'thread.context.updated': {
        contextUsage: ThreadContextUsageDto;
    };
    'thread.subagents.updated': {
        turnId: string;
        activeSubagents: ThreadSubagentDto[];
    };
    'thread.goal.updated': {
        turnId?: string | null;
        goal: ThreadGoalDto | null;
        goalHistory: ThreadGoalDto[];
    };
    'thread.goal.cleared': {
        goalHistory: ThreadGoalDto[];
    };
    'thread.turn.token.updated': {
        turnId: string;
        tokenUsage: ThreadTurnTokenUsageDto;
        priceEstimate: ThreadTurnPriceEstimateDto | null;
    };
    'thread.turn.started': {
        turnId: string;
    };
    'thread.item.started': {
        turnId: string;
        item: ThreadHistoryItemDto;
    };
    'thread.item.completed': {
        turnId: string;
        item: ThreadHistoryItemDto;
    };
    'thread.plan.updated': {
        turnId: string;
        explanation: string | null;
        plan: ThreadLivePlanDto['plan'];
    };
    'thread.request.created': {
        request: ThreadActionRequestDto;
    };
    'thread.request.resolved': {
        requestId: string;
    };
    'thread.output.delta': {
        turnId: string;
        itemId: string;
        sequence: number;
        delta: string;
    };
    'thread.turn.completed': {
        turnId: string;
        status: ThreadTurnDto['status'];
        error: string | null;
    };
    'thread.turn.failed': {
        turnId: string;
        error: string | null;
        willRetry?: boolean;
    };
}
type ThreadEventEnvelope = {
    [Type in keyof ThreadEventPayloadMap]: {
        type: Type;
        threadId: string;
        timestamp: string;
        payload: ThreadEventPayloadMap[Type];
    };
}[keyof ThreadEventPayloadMap];
interface ShellEventPayloadMap {
    'shell.connected': {
        viewerId: string;
        /** The folder the terminal is in; null or missing where the device cannot tell. */
        cwd?: string | null;
        diagnostics?: ShellDiagnosticsDto;
    };
    'shell.status': {
        threadId: string;
        state: ShellStatusDto;
        viewerId?: string;
    };
    'shell.output': {
        data: string;
        replace?: boolean;
        /** Recorded output a viewer gets on attaching, written after a reset. */
        replay?: boolean;
        cursorX?: number;
        cursorY?: number;
        paneHeight?: number;
        cwdBaseName?: string;
        envPrefix?: string;
        isCommandRunning?: boolean;
        /** The terminal's folder, sent when it changed. */
        cwd?: string;
        ptyBytesRead?: number;
        ptyChunksRead?: number;
        replayBytes?: number;
        replayTrimmed?: boolean;
        laggedChunks?: number;
    };
    'shell.detached': {
        threadId: string;
        state: Extract<ShellStatusDto, 'detached'>;
        viewerId: string;
        reason?: string;
    };
    'shell.exited': {
        threadId: string;
        state: Extract<ShellStatusDto, 'exited' | 'not_found'>;
    };
    'shell.error': {
        code: string;
        message: string;
    };
}
type ShellEventEnvelope = {
    [Type in keyof ShellEventPayloadMap]: {
        type: Type;
        shellId: string;
        timestamp: string;
        payload: ShellEventPayloadMap[Type];
    };
}[keyof ShellEventPayloadMap];
interface SupervisorConnectedEnvelope {
    type: 'supervisor.connected';
    timestamp: string;
}
interface SupervisorPongEnvelope {
    type: 'supervisor.pong';
    timestamp: string;
    payload: {
        requestTimestamp: string | null;
    };
}
type SupervisorSocketServerEnvelope = SupervisorConnectedEnvelope | SupervisorPongEnvelope | ThreadEventEnvelope | ShellEventEnvelope;
type SupervisorSocketClientEnvelope = {
    type: 'supervisor.ping';
    timestamp: string;
} | {
    type: 'shell.attach';
    shellId: string;
    cols: number;
    rows: number;
} | {
    type: 'shell.detach';
    shellId: string;
    viewerId: string;
} | {
    type: 'shell.input';
    shellId: string;
    viewerId: string;
    data: string;
} | {
    type: 'shell.resize';
    shellId: string;
    viewerId: string;
    cols: number;
    rows: number;
} | {
    type: 'shell.clear';
    shellId: string;
    viewerId: string;
};
/** Text can arrive as a shorter summary; operation lifecycle must still advance. */
declare function mergeThreadHistoryItem(current: ThreadHistoryItemDto | undefined, incoming: ThreadHistoryItemDto): ThreadHistoryItemDto;

export { type AgentBackendConfigFileSchemaDto, type AgentBackendDto, type AgentBackendHookCommandTemplateDto, type AgentBackendIdDto, type AgentBackendInstallationDto, type AgentBackendManagementSchemaDto, type AgentBackendMetadata, type AgentBackendToolboxActionDto, type AgentBackendToolboxItemSchemaDto, type AgentHookDto, type AgentHookErrorDto, type AgentHookEventNameDto, type AgentHookHandlerTypeDto, type AgentHookSourceDto, type AgentHookTrustStatusDto, type AgentMcpAuthStatusDto, type AgentMcpServerDto, type AgentMcpServerStatusDto, type AgentMcpToolDto, type AgentProviderCapabilitiesDto, type AgentRuntimeStatusDto, type AgentSkillDto, type AgentSkillErrorDto, type AgentSkillInterfaceDto, type AgentSkillScopeDto, type AgentSubscriptionUsageDto, type AgentSubscriptionUsageGroupDto, type AgentSubscriptionUsageWindowDto, type ApiErrorCode, type ApiErrorShape, type ApplyProviderHostConfigArchiveResultDto, type ApprovalMode, type AutoReviewDto, type CollaborationModeDto, type ContextInspectionCategoryDto, type ContextInspectionDetailDto, type ContextInspectionGroupDto, type ContextInspectionGroupItemDto, type ContextInspectionKindDto, type ContextInspectionPrecisionDto, type ContextInspectionSettingsDto, type ContextInspectionSnapshotDto, type CreateProviderHostConfigArchiveInput, type CreateThreadHookInput, type CreateThreadInput, type CreateWorkspaceFromGitInput, type CreateWorkspaceFromPathInput, type CreateWorkspaceInput, type ExportThreadTranscriptInput, type ForkThreadInput, type HarnessProtocolDto, type HealthDto, type ImportPluginInput, type ImportThreadInput, type InterruptTurnInput, type MessageSenderDto, type ModelOptionDto, type PluginArtifactTypeDto, type PluginCapabilitiesDto, type PluginDto, type PluginInstallDto, type PluginManifestDto, type PluginMcpServerDto, type PluginModelHintDto, type PluginRunDto, type PluginServiceDto, type PluginServiceState, type PluginStatusDto, type PluginStatusItemDto, type PluginThreadPanelDto, type PluginWebPanelDto, type PolishedReplyDto, type PromptAttachmentKindDto, type PromptAttachmentManifestEntryDto, type ProviderHostConfigArchiveDto, type ProviderHostConfigArchiveFileDto, type ProviderHostFileDto, type ProviderHostFileNameDto, type ReasoningEffortDto, type ReasoningEffortOptionDto, type RenameProviderHostConfigArchiveInput, type RespondThreadActionRequestInput, type ResumeThreadInput, type RuntimeConfigDto, type SandboxModeDto, type SendThreadPromptInput, type ShellAttachInput, type ShellCreateInput, type ShellDetachInput, type ShellDiagnosticsDto, type ShellEventEnvelope, type ShellEventPayloadMap, type ShellInputInput, type ShellResizeInput, type ShellSessionDto, type ShellStatusDto, type SupervisorConnectedEnvelope, type SupervisorPongEnvelope, type SupervisorSocketClientEnvelope, type SupervisorSocketServerEnvelope, type ThreadActionQuestionDto, type ThreadActionQuestionOptionDto, type ThreadActionRequestAnswerDto, type ThreadActionRequestDto, type ThreadActivityNoteDto, type ThreadAnsweredRequestDto, type ThreadArtifactDto, type ThreadContextInspectionDto, type ThreadContextStepDto, type ThreadContextStepsDto, type ThreadContextTotalsDto, type ThreadContextUsageDto, type ThreadDetailDto, type ThreadDto, type ThreadEventEnvelope, type ThreadEventPayloadMap, type ThreadExportFormatDto, type ThreadExportPdfModeDto, type ThreadExportPdfProfileDto, type ThreadExportTurnOptionDto, type ThreadExportTurnOptionsDto, type ThreadForkResultDto, type ThreadForkTurnOptionDto, type ThreadGlanceDto, type ThreadGoalDto, type ThreadGoalStatusDto, type ThreadHistoryItemDetailDto, type ThreadHistoryItemDto, type ThreadHookTargetInput, type ThreadHooksDto, type ThreadLiveItemsDto, type ThreadLivePlanDto, type ThreadMcpServersDto, type ThreadOutlinePromptDto, type ThreadOutlineTurnDto, type ThreadPeerWorkDto, type ThreadPendingRequestDto, type ThreadPendingSteerDto, type ThreadPendingWakeDto, type ThreadRequestAnswerDto, type ThreadRequestOperationDto, type ThreadShellStateDto, type ThreadSkillsDto, type ThreadSourceDto, type ThreadStatusDto, type ThreadSubagentDto, type ThreadTurnActivityDto, type ThreadTurnActivitySegmentDto, type ThreadTurnChangedFileDto, type ThreadTurnDto, type ThreadTurnOutlineDto, type ThreadTurnPriceEstimateDto, type ThreadTurnPricingTierDto, type ThreadTurnTokenBreakdownDto, type ThreadTurnTokenUsageDto, type ThreadUsageLimitDto, type TrustThreadHookInput, type UntrustThreadHookInput, type UpdatePluginInput, type UpdateProviderHostFileInput, type UpdateShellInput, type UpdateThreadGoalInput, type UpdateThreadHookInput, type UpdateThreadInput, type UpdateThreadSettingsInput, type UpdateWorkspaceFavoriteInput, type UpdateWorkspaceInput, type UpdateWorkspaceSettingsInput, type VersionDto, type WorkspaceDto, type WorkspaceSettingsDto, type WorkspaceTreeDto, type WorkspaceTreeNodeDto, agentBackendIds, agentBackendMetadata, defaultAgentBackendId, isAgentBackendId, mergeThreadHistoryItem, normalizeAgentBackendId, truncateAutoThreadTitle };
