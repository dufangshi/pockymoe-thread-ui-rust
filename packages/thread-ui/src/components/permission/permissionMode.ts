import type { SandboxModeDto, ThreadDto } from '@pockymoe/shared';
import type { TranslationKey } from '../../i18n';
import { themeAgentKey } from '../themeAgent';

/** What a thread's agent may do without asking. New threads get `full`. */
export type PermissionMode = 'full' | 'ask' | 'read';

export const PERMISSION_SANDBOX: Record<PermissionMode, SandboxModeDto> = {
  full: 'danger-full-access',
  ask: 'workspace-write',
  read: 'read-only',
};

export const PERMISSION_LABEL: Record<PermissionMode, TranslationKey> = {
  full: 'chat.permissionFull',
  ask: 'chat.permissionAsk',
  read: 'chat.permissionRead',
};

export function permissionModeOf(thread: Pick<ThreadDto, 'approvalMode' | 'sandboxMode'>): PermissionMode {
  if (thread.sandboxMode === 'read-only') return 'read';
  return thread.approvalMode === 'yolo' || thread.sandboxMode === 'danger-full-access' ? 'full' : 'ask';
}

/** What the mode means for this agent: each one asks about different things. */
export function permissionHint(mode: PermissionMode, agent: string | null | undefined): TranslationKey {
  if (mode === 'full') return 'chat.permissionFullHint';
  if (mode === 'read') return 'chat.permissionReadHint';
  const key = themeAgentKey(agent);
  return key === 'codex' ? 'chat.permissionAskCodex' : key === 'claude' ? 'chat.permissionAskClaude' : 'chat.permissionAskOther';
}

/** Codex holds a running turn to the permission it started with, so asking more
    begins with the next turn. Asking less is up to Pockymoe and works at once. */
export function appliesNextTurn(from: PermissionMode, to: PermissionMode, agent: string | null | undefined): boolean {
  return to !== 'full' && to !== from && themeAgentKey(agent) === 'codex';
}
