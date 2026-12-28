import { createContext, useContext } from 'react';
import type { ThreadAnsweredRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';

const NONE: readonly ThreadAnsweredRequestDto[] = [];

/** What people answered to the requests of the turn being drawn. */
export const AnsweredRequestsContext = createContext(NONE);

const isAbout = (record: ThreadAnsweredRequestDto, itemId: string) =>
  Boolean(record.itemId) && (itemId === record.itemId || itemId.endsWith(`:${record.itemId}`));

/** An approval of one operation belongs to that operation and folds with it. A
    plan's approval and the answers to a question are the reader's own words. */
export const isOperationApproval = (record: ThreadAnsweredRequestDto) =>
  record.kind === 'permissionRequest' && record.operation !== 'plan';

/** The approvals given for one operation of the turn. */
export function useItemApprovals(itemId: string): readonly ThreadAnsweredRequestDto[] {
  const records = useContext(AnsweredRequestsContext);
  return records.length ? records.filter((record) => isOperationApproval(record) && isAbout(record, itemId)) : NONE;
}

const asItem = (record: ThreadAnsweredRequestDto): ThreadHistoryItemDto => ({
  id: `answered:${record.id}`, kind: 'answeredRequest', text: record.subject, createdAt: record.createdAt, answeredRequest: record,
});

/** The reader's own answers in a turn, which stay in sight when it folds. */
export const answerItems = (records: readonly ThreadAnsweredRequestDto[] | undefined): ThreadHistoryItemDto[] =>
  (records ?? NONE).filter((record) => !isOperationApproval(record)).map(asItem);

/** A turn's items with its answers where they were given: after the item that
    asked, else by time. An approval whose operation is in the list is drawn with
    it; one whose operation the turn has not loaded waits for it. */
export function withAnsweredRequests(
  items: ThreadHistoryItemDto[],
  records: readonly ThreadAnsweredRequestDto[] | undefined,
  { allLoaded, ended }: { allLoaded: boolean; ended: boolean },
): ThreadHistoryItemDto[] {
  if (!records?.length) return items;
  const placed = [...items];
  for (const record of records) {
    let at = placed.findIndex((item) => isAbout(record, item.id));
    if (isOperationApproval(record) && (at >= 0 || !allLoaded)) continue;
    if (at < 0) {
      const time = Date.parse(record.createdAt);
      at = placed.findLastIndex((item) => Date.parse(item.createdAt ?? '') <= time);
      if (at < 0) at = placed.findLastIndex((item) => item.kind === 'userMessage');
      // Nothing follows a finished turn's last message: it went on after the answer.
      if (ended && at === placed.length - 1 && placed[at]?.kind === 'agentMessage') at -= 1;
    }
    while (placed[at + 1]?.kind === 'answeredRequest') at += 1;
    placed.splice(at + 1, 0, asItem(record));
  }
  return placed;
}
