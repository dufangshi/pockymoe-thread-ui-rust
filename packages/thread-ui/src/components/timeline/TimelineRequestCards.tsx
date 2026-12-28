import { translate, useI18n } from '../../i18n';

import type {
  ThreadActionRequestDto,
  ThreadActivityNoteDto,
} from '@pockymoe/shared';
import {
  formatLongTimestamp,
  formatShortTimestamp,
} from '../threadPresentation';
import { PendingRequestCard, type RespondToRequest } from '../requests/PendingRequestCard';
import type { RequestEntryAnchor } from './timelineAnchors';

export { PendingRequestCard };

export function ActivityNoteCard({
  note,
  onOpenThread,
  onOpenLinkedThread,
}: {
  note: ThreadActivityNoteDto;
  onOpenThread?: ((threadId: string) => void) | undefined;
  onOpenLinkedThread?: ((threadId: string) => void) | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  const title =
    note.kind === 'forkCreated'
      ? translate("chat.fork")
      : note.kind === 'forkSource'
        ? translate("chat.forkSource")
        : note.kind === 'goal'
          ? translate("chat.goal")
          : translate("chat.system");
  const body =
    note.kind === 'forkCreated'
      ? `Thread forked from Turn ${note.turnIndex ?? '?'}`
      : note.kind === 'forkSource'
        ? `Forked from ${note.linkedThreadTitle ?? translate("chat.sourceThread")} at Turn ${note.turnIndex ?? '?'}`
        : note.text ?? '';

  return (
    <div className="timeline-activity-card w-full rounded-2xl border px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <p className="timeline-meta-text text-[11px] uppercase tracking-[0.2em]">
          {title}
        </p>
        <time
          dateTime={note.createdAt}
          title={formatLongTimestamp(note.createdAt)}
          className="timeline-meta-text text-[10px]"
        >
          {formatShortTimestamp(note.createdAt)}
        </time>
      </div>
      <p className="timeline-primary-text mt-1 text-[13px] leading-5">{body}</p>
      {note.linkedThreadId ? (
        <button
          type="button"
          onClick={() => {
            const linkedThreadId = note.linkedThreadId;
            if (!linkedThreadId) {
              return;
            }
            onOpenLinkedThread?.(linkedThreadId);
            onOpenThread?.(linkedThreadId);
          }}
          className="relative z-10 mt-2 inline-flex cursor-pointer rounded-full border border-amber-300/30 px-3 py-1.5 text-xs text-amber-100 transition hover:bg-amber-300/10"
        >
          {note.kind === 'forkCreated' ? translate("chat.openFork") : translate("chat.backToSource")}
        </button>
      ) : null}
    </div>
  );
}

export function ActivityNoteSection({
  notes,
  onOpenThread,
  onOpenLinkedThread,
}: {
  notes: ThreadActivityNoteDto[];
  onOpenThread?: ((threadId: string) => void) | undefined;
  onOpenLinkedThread?: ((threadId: string) => void) | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  if (notes.length === 0) {
    return null;
  }

  return (
    <div className="thread-graph-message-section space-y-3 px-3 py-4 sm:px-5">
      {notes.map((note) => (
        <ActivityNoteCard
          key={note.id}
          note={note}
          onOpenThread={onOpenThread}
          onOpenLinkedThread={onOpenLinkedThread}
        />
      ))}
    </div>
  );
}

export function RequestEntrySection({
  entries,
  respondingRequestId,
  onRespondToRequest,
}: {
  entries: RequestEntryAnchor[];
  respondingRequestId?: string | null | undefined;
  onRespondToRequest?: RespondToRequest | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="thread-graph-message-section space-y-3 px-3 py-4 sm:px-5">
      {entries.map((entry) => (
        <PendingRequestCard
          key={entry.id}
          request={entry.request}
          busy={respondingRequestId === entry.request.id}
          onRespond={onRespondToRequest}
        />
      ))}
    </div>
  );
}

export function RequestEntrySectionForTurn({
  requests,
  respondingRequestId,
  onRespondToRequest,
}: {
  requests: ThreadActionRequestDto[];
  respondingRequestId?: string | null | undefined;
  onRespondToRequest?: RespondToRequest | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  const entries: RequestEntryAnchor[] = requests.map((request) => ({
    kind: 'request' as const,
    id: request.id,
    createdAt: request.createdAt,
    request,
  })).sort((left, right) => left.createdAt.localeCompare(right.createdAt));

  return (
    <RequestEntrySection
      entries={entries}
      respondingRequestId={respondingRequestId}
      onRespondToRequest={onRespondToRequest}
    />
  );
}

type ActivityRequestEntry =
  | RequestEntryAnchor
  | {
      kind: 'activity';
      id: string;
      createdAt: string;
      note: ThreadActivityNoteDto;
    };

export function ActivityRequestEntrySection({
  entries,
  respondingRequestId,
  onRespondToRequest,
  onOpenThread,
  onOpenLinkedThread,
}: {
  entries: ActivityRequestEntry[];
  respondingRequestId?: string | null | undefined;
  onRespondToRequest?: RespondToRequest | undefined;
  onOpenThread?: ((threadId: string) => void) | undefined;
  onOpenLinkedThread?: ((threadId: string) => void) | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="thread-graph-message-section space-y-3 px-3 py-4 sm:px-5">
      {[...entries]
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map((entry) =>
          entry.kind === 'activity' ? (
            <ActivityNoteCard
              key={entry.id}
              note={entry.note}
              onOpenThread={onOpenThread}
              onOpenLinkedThread={onOpenLinkedThread}
            />
          ) : (
            <PendingRequestCard
              key={entry.id}
              request={entry.request}
              busy={respondingRequestId === entry.request.id}
              onRespond={onRespondToRequest}
            />
          ),
        )}
    </div>
  );
}
