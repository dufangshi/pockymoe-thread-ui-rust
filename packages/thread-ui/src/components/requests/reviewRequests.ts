import { createContext, useContext } from 'react';
import type { RespondThreadActionRequestInput, ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate } from '../../i18n';
import { AnsweredRequestsContext } from './answeredRequests';
import type { RespondToRequest } from './PendingRequestCard';

/** Allowing what the agent's automatic review stopped is an answer like any
    other, to a request named after the operation (docs/auto-approval.md). */
export interface ReviewRequests {
  /** Missing where the reader may not answer. */
  respond?: RespondToRequest | undefined;
  /** What the request dock shows already. */
  pending: readonly string[];
}
export const NO_REVIEW_REQUESTS: ReviewRequests = { pending: [] };
export const ReviewRequestsContext = createContext(NO_REVIEW_REQUESTS);

/** The dock's card of a review that ended without a verdict. */
export const isReviewRequest = (request: Pick<ThreadActionRequestDto, 'id'>) => request.id.startsWith('review:');

/** The answer that allows it; the agent reads the words as the person's next message. */
export const allowReviewed = (operation: string): RespondThreadActionRequestInput => ({
  answers: {
    permission: { answers: ['Yes'] },
    review: { answers: [`${translate('chat.reviewAllowMessage')}\n\n${operation}`] },
  },
});

/** How to allow a stopped operation, while nobody has decided on it. */
export function useReviewOverride(item: ThreadHistoryItemDto): { id: string; respond: RespondToRequest } | null {
  const { respond, pending } = useContext(ReviewRequestsContext);
  const answered = useContext(AnsweredRequestsContext);
  const { requestId: id, allow } = item.autoReview ?? {};
  return id && allow && respond && !pending.includes(id) && !answered.some((record) => record.id === id) ? { id, respond } : null;
}
