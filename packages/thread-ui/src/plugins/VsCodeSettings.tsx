import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginServiceDto } from '@pockymoe/shared';
import { useI18n, type TranslationKey } from '../i18n';
import { ErrorMark } from '../components/copy/ErrorMark';
import { confirmAsync } from '../components/menu/confirmAsync';
import { useDevicePlugins } from './ThreadPluginScope';
import type { PluginSettingsContext } from './plugin-types';

const STATE_LABEL: Record<PluginServiceDto['state'], TranslationKey> = {
  notInstalled: 'vscodeServer.state.notInstalled',
  installing: 'vscodeServer.state.installing',
  stopped: 'vscodeServer.state.stopped',
  running: 'vscodeServer.state.running',
  error: 'vscodeServer.state.error',
};
const POLL_MS = 2000;

function serviceOf(output: unknown): PluginServiceDto | null {
  if (!output || typeof output !== 'object') return null;
  const value = output as PluginServiceDto;
  return typeof value.state === 'string' && value.state in STATE_LABEL ? value : null;
}

/**
 * The editor's device settings: whether openvscode-server is installed and
 * running, install and remove, and how long it may sit idle. State comes from
 * the device's `status` action; installing runs on the device and is polled.
 */
export function VsCodeSettings({ pluginId, load, save, plugin }: PluginSettingsContext) {
  const { t } = useI18n();
  const run = useDevicePlugins().adapter?.runPluginAction;
  const [service, setService] = useState<PluginServiceDto | null>(() => serviceOf(plugin?.capabilities.service));
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState<number | null>(null);
  const [stored, setStored] = useState<number | null>(null);
  const [idle, setIdle] = useState<number>(Number.NaN);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const refresh = useCallback(async () => {
    if (!run) return;
    try {
      const next = serviceOf((await run(pluginId, 'status', {})).output);
      if (!mounted.current) return;
      setService(next);
      setStatusError(null);
    } catch (failure) {
      // A background poll keeps the last answer (ui-principles §11).
      if (mounted.current) setStatusError(failure instanceof Error ? failure.message : String(failure));
    }
  }, [pluginId, run]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (service?.state !== 'installing') return;
    const timer = setInterval(() => { void refresh(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, service?.state]);
  useEffect(() => {
    setLoadError(null);
    load().then(snapshot => {
      if (!mounted.current) return;
      const minutes = Number(snapshot.values.idleMinutes ?? 15);
      setRevision(snapshot.revision);
      setStored(minutes);
      setIdle(minutes);
    }, (failure: unknown) => {
      if (mounted.current) setLoadError(failure instanceof Error ? failure.message : String(failure));
    });
  }, [load, loadAttempt]);

  const act = async (action: 'install' | 'remove') => {
    if (!run) return;
    if (action === 'remove' && !(await confirmAsync({
      title: t('vscodeServer.removeTitle'),
      description: t('vscodeServer.removeDescription'),
      confirmLabel: t('vscodeServer.remove'),
      tone: 'danger',
    }))) return;
    setBusy(true);
    setActionError(null);
    try {
      const next = serviceOf((await run(pluginId, action, {})).output);
      if (mounted.current) setService(next);
    } catch (failure) {
      if (mounted.current) setActionError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const saveIdle = async () => {
    if (revision === null || !Number.isInteger(idle)) return;
    setSaveState('saving');
    try {
      const saved = await save({ revision, values: { idleMinutes: idle } });
      if (!mounted.current) return;
      setRevision(saved.revision);
      setStored(Number(saved.values.idleMinutes ?? idle));
      setSaveState('saved');
    } catch {
      if (mounted.current) setSaveState('failed');
    }
  };

  const state = service?.state;
  const installed = service?.installed ?? (state === 'stopped' || state === 'running');
  return <div className="plugin-settings-form vscode-settings">
    <div className="plugin-settings-field">
      <span id={`${pluginId}-state`}>{t('vscodeServer.state')}</span>
      <p className="vscode-settings-state" aria-labelledby={`${pluginId}-state`} role="status" data-state={state ?? 'unknown'}>
        <span>{state ? t(STATE_LABEL[state]) : '…'}</span>
        {state === 'error' && service?.error ? <ErrorMark message={t('vscodeServer.state.error')} detail={service.error} onRetry={() => void act('install')} /> : null}
        {statusError ? <ErrorMark message={t('vscodeServer.stateFailed')} detail={statusError} onRetry={() => void refresh()} /> : null}
      </p>
      {service?.version ? <p>{t('vscodeServer.version', { version: service.version })}</p> : null}
    </div>
    <div className="plugin-settings-actions">
      {!installed && <button type="button" className="plugin-settings-save" disabled={busy || !run || state === 'installing'} onClick={() => void act('install')}>
        {t(state === 'error' ? 'vscodeServer.retry' : 'vscodeServer.install')}
      </button>}
      {installed && <button type="button" className="vscode-settings-remove" disabled={busy || !run} onClick={() => void act('remove')}>
        {t('vscodeServer.remove')}
      </button>}
      {actionError ? <ErrorMark message={t('vscodeServer.actionFailed')} detail={actionError} /> : null}
    </div>
    <form className="plugin-settings-field" onSubmit={event => { event.preventDefault(); void saveIdle(); }}>
      <label htmlFor={`${pluginId}-idle`}>{t('vscodeServer.idleMinutes')}</label>
      <input id={`${pluginId}-idle`} type="number" min={1} max={1440} step={1} required aria-describedby={`${pluginId}-idle-hint`}
        disabled={revision === null || saveState === 'saving'} value={Number.isNaN(idle) ? '' : idle}
        onChange={event => { setIdle(event.target.valueAsNumber); setSaveState('idle'); }} />
      <p id={`${pluginId}-idle-hint`}>{t('vscodeServer.idleMinutesHint')}</p>
      {loadError ? <ErrorMark message={t('vscodeServer.loadFailed')} detail={loadError} onRetry={() => setLoadAttempt(value => value + 1)} /> : null}
      <div className="plugin-settings-actions">
        <button type="submit" className="plugin-settings-save" disabled={revision === null || saveState === 'saving' || idle === stored || !Number.isInteger(idle)}>{t('vscodeServer.save')}</button>
        {saveState === 'saved' ? <span role="status" className="plugin-settings-hint">{t('vscodeServer.saved')}</span> : null}
        {saveState === 'failed' ? <ErrorMark message={t('vscodeServer.saveFailed')} onRetry={() => void saveIdle()} /> : null}
      </div>
    </form>
    <p className="settings-note plugin-settings-hint">{t('vscodeServer.resources')}</p>
    <p className="settings-note plugin-settings-hint">{t('vscodeServer.access')}</p>
  </div>;
}
