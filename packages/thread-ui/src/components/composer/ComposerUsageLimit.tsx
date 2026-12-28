import { Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ThreadUsageLimitDto } from '@pockymoe/shared';

import { getLocale, translate, useI18n } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';

/** The time of day it comes back, with the day when that is not today. */
function resetTime(at: Date, now: Date) {
  const time = at.toLocaleTimeString(getLocale(), { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === now.toDateString()) return time;
  return `${at.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })} ${time}`;
}

/** The latest turn stopped at the account's usage limit: when it comes back, and
    a switch (off until the person turns it on) to go on by itself then. */
export function ComposerUsageLimit({ limit, onResume }: {
  limit: ThreadUsageLimitDto;
  onResume?: (resume: boolean) => Promise<void> | void;
}) {
  useI18n();
  const [now, setNow] = useState(() => new Date());
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!limit.resetsAt) return null;
  const at = new Date(limit.resetsAt);
  const back = at <= now;
  const resume = saving ?? limit.resume;

  async function change(next: boolean) {
    if (!onResume) return;
    setSaving(next);
    setError(null);
    try {
      await onResume(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="thread-composer-limit" data-back={back || undefined}>
      <Hourglass aria-hidden="true" />
      <span className="thread-composer-limit-text">
        {back
          ? translate(resume ? 'chat.limitContinuing' : 'chat.limitBack')
          : <><b>{translate('chat.limitUsedUp')}</b> {translate('chat.limitUntil', { time: resetTime(at, now) })}</>}
      </span>
      {error ? <ErrorMark message={error} /> : null}
      {onResume && !(back && !resume) ? (
        <label className="thread-composer-limit-switch">
          {translate('chat.limitResume')}
          <input type="checkbox" role="switch" checked={resume} disabled={saving !== null} onChange={(event) => void change(event.target.checked)} />
        </label>
      ) : null}
    </div>
  );
}
