import type { ModelOptionDto, SandboxModeDto, ThreadDto, UpdateThreadSettingsInput } from '@pockymoe/shared';
import type { TranslationKey } from '../../i18n';
import { themeAgentKey } from '../themeAgent';

/** What a thread's agent may do without asking. New threads get `full`. */
export type PermissionMode = 'full' | 'auto' | 'ask' | 'read';

const SANDBOX: Record<Exclude<PermissionMode, 'auto'>, SandboxModeDto> = {
  full: 'danger-full-access',
  ask: 'workspace-write',
  read: 'read-only',
};

/** The settings a mode stands for. Every Supervisor knows the sandbox alone;
    `auto` is offered only by one that knows it. */
export const permissionSettings = (mode: PermissionMode): UpdateThreadSettingsInput =>
  mode === 'auto' ? { approvalMode: 'auto' } : { sandboxMode: SANDBOX[mode] };

export const PERMISSION_LABEL: Record<PermissionMode, TranslationKey> = {
  full: 'chat.permissionFull',
  auto: 'chat.permissionAuto',
  ask: 'chat.permissionAsk',
  read: 'chat.permissionRead',
};

export function permissionModeOf(thread: Pick<ThreadDto, 'approvalMode' | 'sandboxMode'>): PermissionMode {
  if (thread.sandboxMode === 'read-only') return 'read';
  if (thread.approvalMode === 'yolo' || thread.sandboxMode === 'danger-full-access') return 'full';
  return thread.approvalMode === 'auto' ? 'auto' : 'ask';
}

/** Whether the agent reviews approvals itself with this model. The device says
    so; a Supervisor that does not know the mode says nothing. */
export function offersAutoApproval(
  agentOffers: boolean | null | undefined,
  models: readonly ModelOptionDto[],
  model: string | null | undefined,
): boolean {
  return models.find((entry) => entry.model === model)?.autoApproval ?? agentOffers ?? false;
}

/** What the mode means for this agent: each one asks about different things. */
export function permissionHint(mode: PermissionMode, agent: string | null | undefined): TranslationKey {
  if (mode === 'full') return 'chat.permissionFullHint';
  if (mode === 'auto') return 'chat.permissionAutoHint';
  if (mode === 'read') return 'chat.permissionReadHint';
  const key = themeAgentKey(agent);
  return key === 'codex' ? 'chat.permissionAskCodex' : key === 'claude' ? 'chat.permissionAskClaude' : 'chat.permissionAskOther';
}

/** Codex holds a running turn to the permission it started with, so asking more
    begins with the next turn. Asking less is up to Pockymoe and works at once. */
export function appliesNextTurn(from: PermissionMode, to: PermissionMode, agent: string | null | undefined): boolean {
  return to !== 'full' && to !== from && themeAgentKey(agent) === 'codex';
}
