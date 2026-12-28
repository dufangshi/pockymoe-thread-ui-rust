import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import type { AutoReviewDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';
import { confirmAsync } from '../menu/confirmAsync';
import { allowReviewed, useReviewOverride } from './reviewRequests';

/** On a row the agent's automatic review let through. */
export function AutoReviewMark({ review }: { review: AutoReviewDto | null | undefined }) {
  useI18n();
  if (review?.status !== 'approved') return null;
  const label = translate('chat.reviewApproved');
  return <span className="auto-review-mark" role="img" aria-label={label} title={review.reason ? `${label} · ${review.reason}` : label}><ShieldCheck aria-hidden="true" /></span>;
}

/** Under a row the review stopped: why, and allowing it after all. */
export function AutoReviewNote({ item, operation }: { item: ThreadHistoryItemDto; operation: string }) {
  useI18n();
  const override = useReviewOverride(item);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const review = item.autoReview;
  if (!review || review.status === 'approved') return null;
  const denied = review.status === 'denied';
  const Icon = denied ? ShieldX : ShieldAlert;
  const said = translate(denied ? 'chat.reviewDenied' : 'chat.reviewUnchecked');
  const allow = async () => {
    if (!override || sending) return;
    const label = translate('chat.reviewAllow');
    // The review stopped it for a reason, so allowing it is never one stray tap.
    if (!await confirmAsync({
      title: translate('chat.reviewAllowTitle'), confirmLabel: label, tone: 'danger',
      description: [operation, review.reason, translate('chat.reviewAllowHint')].filter(Boolean).join('\n\n'),
    })) return;
    if (!alive.current) return;
    setSending(true);
    setFailure(null);
    try { await override.respond(override.id, allowReviewed(operation)); }
    catch (error) { if (alive.current) setFailure(error instanceof Error && error.message ? error.message : translate('chat.requestNotSent')); }
    finally { if (alive.current) setSending(false); }
  };
  return (
    <div className="auto-review-note" data-review={review.status}>
      <Icon aria-hidden="true" />
      <span>{review.reason ? translate('chat.answeredWithWords', { said, words: review.reason }) : said}
        {override ? <button type="button" disabled={sending} onClick={() => void allow()}>{translate(sending ? 'chat.submitting' : 'chat.reviewAllow')}</button> : null}
        {failure ? <ErrorMark message={failure} onRetry={() => void allow()} retryLabel={translate('common.retry')} /> : null}
      </span>
    </div>
  );
}
