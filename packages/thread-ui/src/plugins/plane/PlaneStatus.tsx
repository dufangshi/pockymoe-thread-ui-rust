import { RefreshCw } from 'lucide-react';
import { useI18n, type TranslationKey } from '../../i18n';
import { ErrorMark } from '../../components/copy/ErrorMark';

/** The device's `status` action output (docs/plane.md#status-and-dry-run). */
export interface PlaneStatusDto {
  enabled: boolean;
  source: 'api' | 'bridge';
  connection: { id: string; name: string; protocol: string; host?: string | null } | null;
  connectionMissing: boolean;
  activity: { state?: string; error?: string; until?: string } | null;
  feed: { status: string; error: string | null; lastPollAt: string | null; lastPollOk: string | null; cursor: number | null; head: number | null; lastEventId: number | null; lastEventAt: string | null };
  /** The work-item index (newer devices only). */
  index?: { items?: number; ready?: boolean; lastSyncAt?: string | null; lastReconcileAt?: string | null; me?: { name?: string; email?: string } | null; errors?: Array<{ project: string; error: string }>; error?: string; agentQuery?: boolean; available?: boolean };
  /** Agent writes (newer devices only). */
  writes?: { agentCreate?: boolean; available?: boolean; connection?: { id: string; name: string }; error?: string };
  sourceStatus: { kind?: string; requestsPerMinute?: number; intervalSeconds?: number; requestsLastCycle?: number; lastPlanePollAt?: string | null; nextPollAt?: string | null; backoffUntil?: string | null; projectErrors?: Array<{ project: string; error: string }>; sweeping?: boolean };
  pending: number;
  rules: Array<{ name: string; enabled: boolean; thread: string; mode: string; once: boolean; matched: number; delivered: number; failedAttempts: number; gaveUp: number; onceSkipped: number; lastError: string | null; lastDeliveredAt: string | null; retrying: number }>;
  invalidRules: Array<{ index: number | null; name: string | null; errors: string[] }>;
  warnings: string[];
  errors: Array<{ at: string; where: string; message: string }>;
  migration: { pluginId: string; installed: boolean; enabled: boolean; dataFound: boolean; importedAt: string | null };
}

export function readStatus(output: unknown): PlaneStatusDto | null {
  if (!output || typeof output !== 'object') return null;
  const value = output as PlaneStatusDto;
  return value.feed && Array.isArray(value.rules) && value.migration ? value : null;
}

const STATES: Record<string, TranslationKey> = {
  polling: 'plane.state.polling',
  backoff: 'plane.state.backoff',
  needs_reauth: 'plane.state.needsReauth',
  notConfigured: 'plane.state.notConfigured',
  error: 'plane.state.error',
  off: 'plane.state.off',
};

/**
 * Reachability, cursor, per-rule counts and recent errors. A failed background
 * refresh keeps the last answer (ui-principles §11); errors in the history are
 * listed as recorded.
 */
export function PlaneStatus({ status, failed, refreshing, onRefresh }: {
  status: PlaneStatusDto | null;
  failed: string | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t, formatDate, formatNumber } = useI18n();
  const when = (iso: string | null | undefined) => (iso ? formatDate(iso, { dateStyle: 'short', timeStyle: 'medium' }) : t('plane.never'));
  const state = !status?.enabled ? 'off' : status.activity?.state ?? (status.feed.status === 'needs_reauth' ? 'needs_reauth' : 'polling');
  const api = status?.sourceStatus?.kind === 'api' ? status.sourceStatus : null;
  return (
    <section className="plane-settings-section" aria-labelledby="plane-status-title">
      <header className="plane-section-header">
        <h3 id="plane-status-title">{t('plane.status')}</h3>
        <button type="button" className="plane-icon-button" aria-label={t('plane.refresh')} title={t('plane.refresh')} disabled={refreshing} onClick={onRefresh}>
          <RefreshCw size={14} aria-hidden />
        </button>
        {failed && !status && <ErrorMark message={t('plane.statusFailed')} detail={failed} onRetry={onRefresh} />}
      </header>
      {status && (
        <>
          <dl className="plane-status-list">
            <div>
              <dt>{t('plane.statusState')}</dt>
              <dd data-state={state}>
                <span>{t(STATES[state] ?? 'plane.state.polling')}</span>
                {status.activity?.error && state !== 'polling' ? <ErrorMark message={t(STATES[state] ?? 'plane.state.error')} detail={status.activity.error} announce={false} /> : null}
                {state === 'backoff' && status.activity?.until ? <span className="plane-muted"> · {t('plane.retryAt', { time: when(status.activity.until) })}</span> : null}
              </dd>
            </div>
            <div>
              <dt>{t('plane.statusSource')}</dt>
              <dd>{t(status.source === 'bridge' ? 'plane.source.bridge' : 'plane.source.api')}{status.connection ? ` · ${status.connection.name}${status.connection.host ? ` (${status.connection.host})` : ''}` : ''}</dd>
            </div>
            <div>
              <dt>{t('plane.statusLastPoll')}</dt>
              <dd>
                {when(status.feed.lastPollAt)}
                {status.feed.status !== 'ok' && status.feed.error ? <ErrorMark message={t('plane.lastPollFailed')} detail={status.feed.error} announce={false} /> : null}
              </dd>
            </div>
            <div>
              <dt>{t('plane.statusCursor')}</dt>
              <dd>{status.feed.cursor ?? '—'}{status.feed.head !== null ? ` · ${t('plane.head', { head: status.feed.head })}` : ''}{status.pending ? ` · ${t('plane.retrying', { count: status.pending })}` : ''}</dd>
            </div>
            <div>
              <dt>{t('plane.statusLastEvent')}</dt>
              <dd>{status.feed.lastEventId ? `#${status.feed.lastEventId} · ${when(status.feed.lastEventAt)}` : t('plane.noEvents')}</dd>
            </div>
            {api && (
              <div>
                <dt>{t('plane.statusBudget')}</dt>
                <dd>
                  {t('plane.budget', { used: api.requestsLastCycle ?? 0, perMinute: api.requestsPerMinute ?? 0, interval: api.intervalSeconds ?? 0 })}
                  {api.nextPollAt ? ` · ${t('plane.nextPoll', { time: when(api.nextPollAt) })}` : ''}
                  {api.backoffUntil ? ` · ${t('plane.rateLimited', { time: when(api.backoffUntil) })}` : ''}
                  {api.sweeping ? ` · ${t('plane.sweeping')}` : ''}
                </dd>
              </div>
            )}
            {status.index && status.source === 'api' && (
              <div>
                <dt>{t('plane.statusIndex')}</dt>
                <dd>
                  {status.index.ready
                    ? t('plane.indexSummary', { items: formatNumber(status.index.items ?? 0), synced: when(status.index.lastSyncAt), reconciled: when(status.index.lastReconcileAt) })
                    : t('plane.indexBuilding')}
                  {status.index.agentQuery ? ` · ${t('plane.agentsCanQuery')}` : ''}
                  {status.index.error || status.index.errors?.length ? (
                    <ErrorMark message={t('plane.indexFailed')} announce={false}
                      detail={[status.index.error, ...(status.index.errors ?? []).map(e => `${e.project}: ${e.error}`)].filter(Boolean).join('\n')} />
                  ) : null}
                </dd>
              </div>
            )}
            {status.index && status.source === 'api' && (
              <div>
                <dt>{t('plane.statusMe')}</dt>
                <dd>{status.index.me ? [status.index.me.name, status.index.me.email && `<${status.index.me.email}>`].filter(Boolean).join(' ') : t('plane.meUnknown')}</dd>
              </div>
            )}
            {api?.projectErrors?.length ? (
              <div>
                <dt>{t('plane.statusProjects')}</dt>
                <dd>
                  <span>{t('plane.projectsUnreadable', { count: api.projectErrors.length })}</span>
                  <ErrorMark message={t('plane.projectsUnreadable', { count: api.projectErrors.length })}
                    detail={api.projectErrors.map(p => `${p.project}: ${p.error}`).join('\n')} announce={false} />
                </dd>
              </div>
            ) : null}
          </dl>
          {status.rules.length > 0 && (
            <ul className="plane-status-rules" aria-label={t('plane.statusRules')}>
              {status.rules.map(rule => (
                <li key={rule.name}>
                  <span className="plane-status-rule-name">{rule.name}</span>
                  <span className="plane-muted">
                    {rule.enabled ? t('plane.counts', {
                      matched: formatNumber(rule.matched), delivered: formatNumber(rule.delivered),
                      gaveUp: formatNumber(rule.gaveUp), skipped: formatNumber(rule.onceSkipped),
                    }) : t('plane.ruleDisabled')}
                    {rule.retrying ? ` · ${t('plane.retrying', { count: rule.retrying })}` : ''}
                  </span>
                  {rule.lastError ? <ErrorMark message={t('plane.ruleLastError')} detail={rule.lastError} announce={false} /> : null}
                </li>
              ))}
            </ul>
          )}
          {status.errors.length > 0 && (
            <details className="plane-errors">
              <summary>{t('plane.recentErrors', { count: status.errors.length })}</summary>
              <ul>
                {status.errors.map((e, i) => (
                  <li key={i}><span className="plane-muted">{when(e.at)} · {e.where}</span> {e.message}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
