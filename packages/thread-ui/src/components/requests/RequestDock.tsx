import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import type { ThreadActionRequestDto, ThreadHistoryItemDetailDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { StatusMark } from '../StatusMark';
import { PendingRequestCard, type RespondToRequest } from './PendingRequestCard';
import { requestItem, requestSubject, requestTitle, requestTopic } from './requestPresentation';

/** How long a card that just appeared under the reader's finger ignores presses. */
const SETTLE_MS = 450;
/** How long the dock says that a request was gone before it could be answered. */
const GONE_NOTE_MS = 6000;

type LoadItemDetail = (itemId: string) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;

/** The timeline item an approval is about, with its body: the change to approve
    belongs next to the buttons. A long turn holds back its items and their
    bodies until they are opened, so what is missing is loaded here. */
function useRequestItem(request: ThreadActionRequestDto | null, items: Iterable<ThreadHistoryItemDto> | undefined, load: LoadItemDetail | undefined) {
  const known = useMemo(() => request && items ? requestItem(request, items) : null, [request, items]);
  const [loaded, setLoaded] = useState<{ request: string; item: ThreadHistoryItemDto } | null>(null);
  const wanted = request && request.kind !== 'requestUserInput' && (!known || (known.kind === 'fileChange' && !known.detailText))
    ? known?.id ?? request.itemId ?? null : null;
  const requestId = request?.id;
  useEffect(() => {
    if (!wanted || !requestId || !load) return;
    let alive = true;
    void Promise.resolve().then(() => load(wanted)).then(({ id, kind, title, text }) => {
      if (alive) setLoaded({ request: requestId, item: { id, kind, text: title, detailText: text } });
    }, () => { /* The request's own words still say what it is about. */ });
    return () => { alive = false; };
  }, [wanted, requestId, load]);
  const body = loaded?.request === requestId ? loaded?.item : undefined;
  return known ? body ? { ...known, detailText: body.detailText ?? null } : known : body ?? null;
}

/**
 * What the thread waits for, right above the composer: always in view however
 * far the reader has scrolled, one request at a time, oldest first. It never
 * takes the focus or an Enter meant for the message being written.
 */
export function RequestDock({ requests, items, respondingRequestId, onRespond, loadItemDetail }: {
  requests: readonly ThreadActionRequestDto[];
  /** Timeline items of the running turn, to show what an approval is about. */
  items?: Iterable<ThreadHistoryItemDto> | undefined;
  respondingRequestId?: string | null | undefined;
  onRespond?: RespondToRequest | undefined;
  /** An item's body, which a long conversation loads only when it is opened. */
  loadItemDetail?: LoadItemDetail | undefined;
}) {
  useI18n();
  const [chosen, setChosen] = useState<string | null>(null);
  const [folded, setFolded] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!gone) return;
    const timer = window.setTimeout(() => setGone(false), GONE_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [gone]);
  const at = Math.max(0, requests.findIndex((request) => request.id === chosen));
  const request = requests[at] ?? null;
  const shown = useRef<{ id: string; at: number } | null>(null);
  if (request && shown.current?.id !== request.id) shown.current = { id: request.id, at: performance.now() + SETTLE_MS };
  if (!request) shown.current = null;
  // A new request opens the dock again: folding was about the one before.
  const newest = requests.at(-1)?.id ?? null;
  const lastNewest = useRef(newest);
  useEffect(() => {
    if (newest && newest !== lastNewest.current) setFolded(false);
    lastNewest.current = newest;
  }, [newest]);
  const item = useRequestItem(request, items, loadItemDetail);
  const goneNote = gone ? <p className="request-dock-note" role="status">{translate('chat.requestGone')}</p> : null;
  if (!request) return goneNote ? <div className="request-dock">{goneNote}</div> : null;
  const topic = requestTopic(request, item);
  const many = requests.length > 1;
  const go = (step: number) => {
    const next = requests[(at + step + requests.length) % requests.length]!.id;
    // The reader turned to this one: nothing slipped under their finger.
    shown.current = { id: next, at: 0 };
    setChosen(next);
  };
  return (
    <div className="request-dock" data-folded={folded || undefined} role="region" aria-label={translate('chat.requestDock', { count: requests.length })}>
      {goneNote}
      <p className="sr-only" role="status">{requestTitle(topic)} {requestSubject(request)}</p>
      {folded ? (
        <button type="button" className="request-dock-folded" aria-expanded={false} onClick={() => setFolded(false)}>
          <StatusMark status="waiting" />
          <b>{requestTitle(topic)}</b>
          <span>{requestSubject(request)}</span>
          {many ? <small>{requests.length}</small> : null}
          <ChevronUp aria-hidden="true" data-icon="expand" />
        </button>
      ) : (
        <PendingRequestCard key={request.id} request={request} item={item} busy={respondingRequestId === request.id} onRespond={onRespond}
          armedAt={shown.current?.at ?? 0} onGone={() => setGone(true)}
          controls={<span className="request-dock-controls">
            {many ? <>
              <button type="button" aria-label={translate('chat.requestPrevious')} title={translate('chat.requestPrevious')} onClick={() => go(-1)}><ChevronLeft aria-hidden="true" /></button>
              <span aria-label={translate('chat.requestPosition', { index: at + 1, count: requests.length })}>{at + 1}/{requests.length}</span>
              <button type="button" aria-label={translate('chat.requestNext')} title={translate('chat.requestNext')} onClick={() => go(1)}><ChevronRight aria-hidden="true" /></button>
            </> : null}
            <button type="button" aria-expanded={true} aria-label={translate('chat.requestFold')} title={translate('chat.requestFold')} onClick={() => setFolded(true)}><ChevronDown aria-hidden="true" /></button>
          </span>} />
      )}
    </div>
  );
}
