import { useState } from 'react';
import { translate, useI18n } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';

/** Rejects when the answer did not get through. */
export type AnswerFromList = (threadKey: string, requestId: string, allow: boolean) => Promise<unknown> | void;

/** The answered row leaves and the next one slides under the pointer: for this
    long the rows that remain take no press (as in the dock, ui-principles §7). */
const SETTLE_MS = 450;
let settledAt = 0;

/** Allow or deny a waiting command from the bell, without opening its thread. */
export function NoticeAnswer({ threadKey, requestId, onAnswer }: { threadKey: string; requestId: string; onAnswer: AnswerFromList }) {
  useI18n();
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [failure, setFailure] = useState<{ message: string; allow: boolean } | null>(null);
  const answer = (allow: boolean) => {
    if (state !== 'idle' || performance.now() < settledAt) return;
    setState('sending');
    setFailure(null);
    void Promise.resolve().then(() => onAnswer(threadKey, requestId, allow)).then(() => { settledAt = performance.now() + SETTLE_MS; setState('sent'); }, (error: unknown) => {
      setState('idle');
      setFailure({ message: error instanceof Error && error.message ? error.message : translate('chat.requestNotSent'), allow });
    });
  };
  return (
    <div className="matter-notification-answer">
      {/* Said in words, as in the thread: an answer that only looks sent keeps the agent waiting (ui-principles §11). */}
      {failure ? <span role="alert">{translate('chat.requestNotSent')}<ErrorMark message={failure.message} onRetry={() => answer(failure.allow)} retryLabel={translate('common.retry')} /></span> : null}
      <button type="button" disabled={state !== 'idle'} onClick={() => answer(false)}>{translate('chat.denyRequest')}</button>
      <button type="button" className="is-primary" disabled={state !== 'idle'} onClick={() => answer(true)}>{translate(state === 'idle' ? 'chat.optionAllowOnce' : 'chat.submitting')}</button>
    </div>
  );
}
