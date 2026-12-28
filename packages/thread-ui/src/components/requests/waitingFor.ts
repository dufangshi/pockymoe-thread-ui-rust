import type { ThreadActionRequestDto, ThreadPendingRequestDto } from '@pockymoe/shared';
import { translate } from '../../i18n';
import { commandDanger } from './dangerousCommand';
import { requestSubject, requestTopic } from './requestPresentation';

const LIST_CHARS = 160;

/** The list's own summary of what an open thread waits for. */
export function pendingRequestOf(requests: readonly ThreadActionRequestDto[]): ThreadPendingRequestDto | null {
  const first = requests[0];
  if (!first) return null;
  const subject = requestSubject(first);
  const line = subject.replace(/\s+/g, ' ').slice(0, LIST_CHARS);
  return { count: requests.length, kind: first.kind, createdAt: first.createdAt, id: first.id,
    operation: requestTopic(first) === 'question' ? null : first.operation ?? null, subject: line, truncated: line !== subject };
}

/** One line for a list: "Waiting for approval: npm install". */
export function waitingLine(pending: ThreadPendingRequestDto): string {
  if (pending.kind === 'planDecision' || pending.operation === 'plan') return translate('workbench.waitingPlan');
  const subject = pending.subject?.trim();
  if (!subject) return translate('workbench.waitingForYou');
  return translate(pending.kind === 'requestUserInput' ? 'workbench.waitingAnswer' : 'workbench.waitingApproval', { subject });
}

/** A list may decide only on a command it shows whole, that is the only thing
    waited for and that can be taken back; the rest is decided in the thread. */
export const decidableInList = (pending: ThreadPendingRequestDto): pending is ThreadPendingRequestDto & { id: string } =>
  Boolean(pending.id && pending.subject) && pending.kind === 'permissionRequest' && pending.operation === 'command'
  && pending.count === 1 && !pending.truncated && !commandDanger(pending.subject!);
