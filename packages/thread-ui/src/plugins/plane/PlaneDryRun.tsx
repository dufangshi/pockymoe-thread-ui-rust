import { useId, useState } from 'react';
import { useI18n } from '../../i18n';
import { CopyButton } from '../../components/copy/CopyButton';
import { ErrorMark } from '../../components/copy/ErrorMark';

export interface DryRunResult {
  source: string;
  event: { id: number | null; key: string; type: string | null; identifier: string | null };
  invalidRules: Array<{ index: number | null; name: string | null; errors: string[] }>;
  results: Array<{
    rule: string;
    enabled: boolean;
    matched: boolean;
    reason: string;
    wouldSend?: boolean;
    skipReason?: string | null;
    send?: { thread: string; kind: string; delivery: string; requestId: string; subject: string; text: string };
  }>;
}

/** The dry run's input: a work item identifier, or a pasted event. */
export function dryRunInput(mode: 'identifier' | 'event', identifier: string, eventText: string): { input?: Record<string, unknown>; error?: 'identifier' | 'json' } {
  if (mode === 'identifier') {
    const value = identifier.trim();
    // A work item identifier, or a Slack report's ref.
    return /^[A-Za-z0-9]{1,12}-\d{1,9}$/.test(value) || /^slack:T[A-Z0-9]{1,20}:[CG][A-Z0-9]{1,20}:\d{9,10}\.\d{6}$/.test(value)
      ? { input: { identifier: value } } : { error: 'identifier' };
  }
  try {
    const event: unknown = JSON.parse(eventText);
    if (!event || typeof event !== 'object' || Array.isArray(event)) return { error: 'json' };
    return { input: { event } };
  } catch {
    return { error: 'json' };
  }
}

/**
 * Runs the form's current rules (saved or not) against one event on the device;
 * nothing is sent. Shows each rule's result and the exact message.
 */
export function PlaneDryRun({ run, rules }: {
  run: ((input: Record<string, unknown>) => Promise<unknown>) | undefined;
  rules: Array<Record<string, unknown>>;
}) {
  const { t } = useI18n();
  const scope = useId();
  const [mode, setMode] = useState<'identifier' | 'event'>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [eventText, setEventText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DryRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const parsed = dryRunInput(mode, identifier, eventText);
  const typed = mode === 'identifier' ? !!identifier.trim() : !!eventText.trim();

  const go = async () => {
    if (!run || !parsed.input) return;
    setBusy(true);
    setError(null);
    try {
      setResult((await run({ ...parsed.input, rules })) as DryRunResult);
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="plane-settings-section" aria-labelledby={`${scope}-title`}>
      <header className="plane-section-header"><h3 id={`${scope}-title`}>{t('plane.dryRun')}</h3></header>
      <p className="plugin-settings-hint">{t('plane.dryRunHint')}</p>
      <div role="radiogroup" aria-label={t('plane.dryRunInput')} className="product-segmented is-compact plane-segmented">
        {(['identifier', 'event'] as const).map(value => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} className="product-segment" onClick={() => setMode(value)}>
            {t(value === 'identifier' ? 'plane.dryRunItem' : 'plane.dryRunEvent')}
          </button>
        ))}
      </div>
      <form className="plugin-settings-field" onSubmit={event => { event.preventDefault(); void go(); }}>
        {mode === 'identifier' ? (
          <>
            <label htmlFor={`${scope}-identifier`}>{t('plane.dryRunIdentifier')}</label>
            <input id={`${scope}-identifier`} value={identifier} placeholder="PROJ-12 / slack:T…:C…:ts" spellCheck={false} autoComplete="off"
              onChange={event => setIdentifier(event.target.value)} />
          </>
        ) : (
          <>
            <label htmlFor={`${scope}-event`}>{t('plane.dryRunEventLabel')}</label>
            <textarea id={`${scope}-event`} className="plane-mono" rows={5} value={eventText} spellCheck={false}
              placeholder='{"type": "work_item.created", "workItem": {"identifier": "PROJ-12", …}}'
              onChange={event => setEventText(event.target.value)} />
          </>
        )}
        {typed && parsed.error && <p className="plane-rule-problem" role="alert">{t(parsed.error === 'json' ? 'plane.dryRunBadJson' : 'plane.dryRunBadIdentifier')}</p>}
        <div className="plugin-settings-actions">
          <button type="submit" disabled={!run || busy || !parsed.input}>{t(busy ? 'plane.dryRunning' : 'plane.dryRunGo')}</button>
          {error ? <ErrorMark message={t('plane.dryRunFailed')} detail={error} onRetry={() => void go()} /> : null}
        </div>
      </form>
      {result && (
        <div className="plane-dry-results" role="status">
          <p className="plane-muted">
            {t('plane.dryRunEventLine', { type: result.event.type ?? '—', identifier: result.event.identifier ?? '—', source: t(`plane.dryRunSource.${result.source}` as never) })}
          </p>
          {result.results.length === 0 && <p className="plane-muted">{t('plane.dryRunNoRules')}</p>}
          <ul>
            {result.results.map(r => (
              <li key={r.rule} data-matched={r.matched}>
                <p>
                  <strong>{r.rule}</strong>{' · '}
                  {r.matched
                    ? (r.wouldSend ? t('plane.dryRunWouldSend', { delivery: t(r.send?.delivery === 'queue' ? 'plane.mode.task' : 'plane.mode.inbox') }) : t('plane.dryRunSkip', { reason: r.skipReason ?? '' }))
                    : t('plane.dryRunNoMatch', { reason: r.reason })}
                </p>
                {r.send && (
                  <div className="plane-dry-message">
                    <p><span className="plane-muted">{t('plane.dryRunSubject')}</span> {r.send.subject}</p>
                    <div className="plane-dry-text">
                      <pre>{r.send.text}</pre>
                      <CopyButton value={r.send.text} label={t('plane.dryRunCopy')} />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {result.invalidRules.length > 0 && (
            <ul className="plane-dry-invalid">
              {result.invalidRules.map((r, i) => (
                <li key={i}><strong>{r.name ?? `#${r.index}`}</strong> · {r.errors.join('; ')}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
