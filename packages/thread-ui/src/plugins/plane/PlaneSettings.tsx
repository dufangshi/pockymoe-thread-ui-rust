import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useI18n, type TranslationKey } from '../../i18n';
import { Select } from '../../components/Select';
import { ErrorMark } from '../../components/copy/ErrorMark';
import { confirmAsync } from '../../components/menu/confirmAsync';
import { useDevicePlugins } from '../ThreadPluginScope';
import type { PluginSettingsContext, PluginSettingsSnapshot } from '../plugin-types';
import { PlaneRuleForm } from './PlaneRuleForm';
import { PlaneStatus, readStatus, type PlaneStatusDto } from './PlaneStatus';
import { PlaneDryRun } from './PlaneDryRun';
import { emptyRule, fromJson, rulesProblems, toJson, MAX_RULES, type PlaneRule } from './planeRules';

export interface PlaneValues {
  source: 'api' | 'bridge';
  connectionId: string;
  workspace: string;
  projects: string[];
  apiPollSeconds: number;
  apiRequestsPerMinute: number;
  pollWaitSeconds: number;
  maxAttempts: number;
  agentQuery: boolean;
  indexReconcileMinutes: number;
  agentCreate: boolean;
  writeConnectionId: string;
}

const DEFAULTS: PlaneValues = {
  source: 'api', connectionId: '', workspace: '', projects: [],
  apiPollSeconds: 30, apiRequestsPerMinute: 30, pollWaitSeconds: 45, maxAttempts: 5,
  agentQuery: false, indexReconcileMinutes: 30, agentCreate: false, writeConnectionId: '',
};
const NUMBERS = {
  apiPollSeconds: [10, 3600],
  apiRequestsPerMinute: [1, 600],
  pollWaitSeconds: [0, 50],
  maxAttempts: [1, 20],
  indexReconcileMinutes: [5, 1440],
} as const;
/** Settings an older Supervisor rejects as unknown: sent only when it has them. */
const QUERY_KEYS = ['agentQuery', 'indexReconcileMinutes'] as const;
const WRITE_KEYS = ['agentCreate', 'writeConnectionId'] as const;
const STATUS_POLL_MS = 10_000;

export function readValues(values: Record<string, unknown>): { values: PlaneValues; rules: PlaneRule[] } {
  const number = (key: keyof typeof NUMBERS) => (Number.isInteger(values[key]) ? (values[key] as number) : DEFAULTS[key]);
  return {
    values: {
      source: values.source === 'bridge' ? 'bridge' : 'api',
      connectionId: typeof values.connectionId === 'string' ? values.connectionId : '',
      workspace: typeof values.workspace === 'string' ? values.workspace : '',
      projects: Array.isArray(values.projects) ? values.projects.filter((p): p is string => typeof p === 'string') : [],
      apiPollSeconds: number('apiPollSeconds'),
      apiRequestsPerMinute: number('apiRequestsPerMinute'),
      pollWaitSeconds: number('pollWaitSeconds'),
      maxAttempts: number('maxAttempts'),
      agentQuery: values.agentQuery === true,
      indexReconcileMinutes: number('indexReconcileMinutes'),
      agentCreate: values.agentCreate === true,
      writeConnectionId: typeof values.writeConnectionId === 'string' ? values.writeConnectionId : '',
    },
    rules: Array.isArray(values.rules) ? values.rules.map(fromJson) : [],
  };
}

export function settingsBody(values: PlaneValues, rules: PlaneRule[], queries = true, writes = true): Record<string, unknown> {
  const body: Record<string, unknown> = { ...values, workspace: values.workspace.trim(), rules: rules.map(toJson) };
  if (!queries) for (const key of QUERY_KEYS) delete body[key];
  if (!writes) for (const key of WRITE_KEYS) delete body[key];
  return body;
}

function numberProblem(values: PlaneValues, queries: boolean) {
  return (Object.keys(NUMBERS) as Array<keyof typeof NUMBERS>).find(key => {
    if (key === 'indexReconcileMinutes' && !queries) return false;
    const [lo, hi] = NUMBERS[key];
    const v = values[key];
    return !Number.isInteger(v) || v < lo || v > hi;
  });
}

type Project = { id: string; identifier: string | null; name: string | null };

/**
 * Plane's device settings: the event source and its saved connection, the
 * rules, connect, status and a dry run (Pockymoe docs/plane.md). Settings hold
 * only the connection's id; its key stays in the saved connection.
 */
export function PlaneSettings({ pluginId, load, save, connections }: PluginSettingsContext) {
  const { t } = useI18n();
  const scope = useId();
  const adapter = useDevicePlugins().adapter;
  const run = adapter?.runPluginAction;
  const action = useCallback(async (name: string, input: Record<string, unknown> = {}) => {
    if (!run) throw new Error(t('plane.noDevice'));
    return (await run(pluginId, name, input)).output;
  }, [pluginId, run, t]);

  const [snapshot, setSnapshot] = useState<PluginSettingsSnapshot | null>(null);
  const [values, setValues] = useState<PlaneValues | null>(null);
  const [rules, setRules] = useState<PlaneRule[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveState, setSaveState] = useState<{ state: 'idle' | 'saving' | 'saved' } | { state: 'failed'; message: string }>({ state: 'idle' });
  const [editing, setEditing] = useState<{ index: number | null; rule: PlaneRule } | null>(null);
  const [status, setStatus] = useState<PlaneStatusDto | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectsState, setProjectsState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const [startFrom, setStartFrom] = useState<'keep' | 'now' | 'oldest'>('keep');
  const [connectState, setConnectState] = useState<{ busy: boolean; done?: string; error?: string }>({ busy: false });
  const [importState, setImportState] = useState<{ busy: boolean; done?: string; skipped?: string[]; error?: string }>({ busy: false });
  const mounted = useRef(true);
  // Set again on mount: StrictMode runs this cleanup once in development.
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    setLoadError(null);
    load().then(next => {
      if (!mounted.current) return;
      const read = readValues(next.values);
      setSnapshot(next);
      setValues(read.values);
      setRules(read.rules);
    }, (failure: unknown) => {
      if (mounted.current) setLoadError(failure instanceof Error ? failure.message : String(failure));
    });
  }, [load, loadAttempt]);

  const refresh = useCallback(async (quiet = false) => {
    if (!run) return;
    if (!quiet) setRefreshing(true);
    try {
      const next = readStatus(await action('status'));
      if (!mounted.current) return;
      setStatus(next);
      setStatusError(null);
    } catch (failure) {
      // A background refresh keeps the last answer (ui-principles §11).
      if (mounted.current && !quiet) setStatusError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted.current && !quiet) setRefreshing(false);
    }
  }, [action, run]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => { void refresh(true); }, STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // The device has the query settings when it saved them or reports an index.
  const queries = !!snapshot && ('agentQuery' in snapshot.values || !!status?.index);
  // Likewise for agent writes (a device without them rejects the keys).
  const writes = !!snapshot && ('agentCreate' in snapshot.values || !!status?.writes);
  const saved = useMemo(() => (snapshot ? JSON.stringify(settingsBody(readValues(snapshot.values).values, readValues(snapshot.values).rules, queries, writes)) : ''), [snapshot, queries, writes]);
  const current = values ? JSON.stringify(settingsBody(values, rules, queries, writes)) : '';
  const dirty = !!values && current !== saved;
  const problems = rulesProblems(rules);
  const badNumber = values ? numberProblem(values, queries) : undefined;
  const update = (patch: Partial<PlaneValues>) => {
    setValues(v => (v ? { ...v, ...patch } : v));
    setSaveState({ state: 'idle' });
  };

  const submit = async () => {
    if (!values || !snapshot || problems.size || badNumber || editing) return;
    setSaveState({ state: 'saving' });
    try {
      const next = await save({ revision: snapshot.revision, values: { ...snapshot.values, ...settingsBody(values, rules, queries, writes) } });
      if (!mounted.current) return;
      const read = readValues(next.values);
      setSnapshot(next);
      setValues(read.values);
      setRules(read.rules);
      setSaveState({ state: 'saved' });
      void refresh(true);
    } catch (failure) {
      if (mounted.current) setSaveState({ state: 'failed', message: failure instanceof Error ? failure.message : String(failure) });
    }
  };

  const loadProjects = async () => {
    if (!values) return;
    setProjectsState({ busy: true });
    try {
      const output = (await action('projects', { connectionId: values.connectionId, workspace: values.workspace.trim() })) as { projects?: Project[] };
      if (mounted.current) {
        setProjects(output.projects ?? []);
        setProjectsState({ busy: false });
      }
    } catch (failure) {
      if (mounted.current) setProjectsState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };

  // Selected projects are saved as ids; their names come from Plane once.
  const namesLoaded = useRef(false);
  useEffect(() => {
    if (namesLoaded.current || !values || !values.projects.length || !values.connectionId || !values.workspace.trim() || !run) return;
    namesLoaded.current = true;
    void loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values?.connectionId, values?.workspace, values?.projects.length, run]);

  const connect = async () => {
    setConnectState({ busy: true });
    try {
      const output = (await action('connect', { startFrom })) as { startFrom?: string; head?: number };
      if (!mounted.current) return;
      setConnectState({ busy: false, done: t(`plane.connected.${output.startFrom === 'oldest' ? 'oldest' : output.startFrom === 'keep' ? 'keep' : 'now'}`) });
      void refresh();
    } catch (failure) {
      if (mounted.current) setConnectState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };

  const runImport = async () => {
    if (!(await confirmAsync({
      title: t('plane.importTitle'),
      description: t('plane.importDescription'),
      confirmLabel: t('plane.import'),
      tone: 'primary',
    }))) return;
    setImportState({ busy: true });
    try {
      const output = (await action('import')) as { rules?: number; skippedRules?: Array<{ name: string | null; index: number }>; legacyDisabled?: boolean };
      if (!mounted.current) return;
      setImportState({
        busy: false,
        done: t(output.legacyDisabled ? 'plane.importedOff' : 'plane.imported', { count: output.rules ?? 0 }),
        skipped: (output.skippedRules ?? []).map(r => r.name ?? `#${r.index}`),
      });
      setLoadAttempt(n => n + 1);
      void refresh();
    } catch (failure) {
      if (mounted.current) setImportState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };

  const removeRule = async (index: number) => {
    const rule = rules[index]!;
    if (!(await confirmAsync({
      title: t('plane.removeRuleTitle', { name: rule.name }),
      description: t('plane.removeRuleDescription'),
      confirmLabel: t('plane.removeRule'),
      tone: 'danger',
    }))) return;
    setRules(list => list.filter((_, i) => i !== index));
    setSaveState({ state: 'idle' });
  };

  if (!values) {
    return (
      <div className="plugin-settings-form plane-settings">
        {loadError ? <ErrorMark message={t('plane.loadFailed')} detail={loadError} onRetry={() => setLoadAttempt(n => n + 1)} /> : <p role="status">{t('plane.loading')}</p>}
      </div>
    );
  }

  const migration = status?.migration;
  const offerImport = !!migration && (migration.installed || migration.dataFound) && !migration.importedAt;
  const protocol = values.source === 'api' ? 'plane_api' : 'plane_feed';
  const saving = saveState.state === 'saving';
  const blocked = problems.size > 0 || !!badNumber || !!editing;
  const num = (key: keyof typeof NUMBERS, label: Parameters<typeof t>[0], hint: Parameters<typeof t>[0]) => (
    <div className="plugin-settings-field">
      <label htmlFor={`${scope}-${key}`}>{t(label)}</label>
      <input id={`${scope}-${key}`} type="number" min={NUMBERS[key][0]} max={NUMBERS[key][1]} step={1} required
        aria-describedby={`${scope}-${key}-hint`} value={Number.isNaN(values[key]) ? '' : values[key]}
        onChange={event => update({ [key]: event.target.valueAsNumber } as Partial<PlaneValues>)} />
      <p id={`${scope}-${key}-hint`}>{t(hint, { min: NUMBERS[key][0], max: NUMBERS[key][1] })}</p>
    </div>
  );

  return (
    <div className="plugin-settings-form plane-settings">
      {offerImport && (
        <div className="plane-settings-notice" role="note">
          <p>{t(migration!.enabled ? 'plane.importOfferRunning' : 'plane.importOffer', { id: migration!.pluginId })}</p>
          <div className="plugin-settings-actions">
            <button type="button" className="plugin-settings-save" disabled={importState.busy || !run} onClick={() => void runImport()}>
              {t(importState.busy ? 'plane.importing' : 'plane.importButton')}
            </button>
            {importState.error ? <ErrorMark message={t('plane.importFailed')} detail={importState.error} onRetry={() => void runImport()} /> : null}
          </div>
        </div>
      )}
      {importState.done && (
        <p role="status" className="plugin-settings-hint">
          {importState.done}
          {importState.skipped?.length ? ` ${t('plane.importSkipped', { names: importState.skipped.join(', ') })}` : ''}
        </p>
      )}

      <section className="plane-settings-section" aria-labelledby={`${scope}-source`}>
        <header className="plane-section-header"><h3 id={`${scope}-source`}>{t('plane.sourceTitle')}</h3></header>
        <div role="radiogroup" aria-labelledby={`${scope}-source`} className="product-segmented is-compact plane-segmented">
          {(['api', 'bridge'] as const).map(source => (
            <button key={source} type="button" role="radio" aria-checked={values.source === source} className="product-segment"
              onClick={() => update({ source, connectionId: source === values.source ? values.connectionId : '' })}>
              {t(source === 'api' ? 'plane.source.apiRecommended' : 'plane.source.bridge')}
            </button>
          ))}
        </div>
        <p className="plugin-settings-hint">{t(values.source === 'api' ? 'plane.source.apiHint' : 'plane.source.bridgeHint')}</p>
        <div className="plugin-settings-field" role="group" aria-labelledby={`${scope}-connection`}>
          <span id={`${scope}-connection`}>{t(values.source === 'api' ? 'plane.connectionApi' : 'plane.connectionBridge')}</span>
          {connections
            ? connections.renderPicker({ connectionId: values.connectionId, model: '', protocols: [protocol], disabled: saving, onChange: next => update({ connectionId: next.connectionId }) })
            : <ErrorMark kind="unavailable" message={t('plane.connectionUnavailable')} />}
          <p>{t('plane.connectionHint')}</p>
        </div>
        {values.source === 'api' ? (
          <>
            <div className="plugin-settings-field">
              <label htmlFor={`${scope}-workspace`}>{t('plane.workspace')}</label>
              <input id={`${scope}-workspace`} value={values.workspace} placeholder="acme" spellCheck={false} autoComplete="off"
                aria-describedby={`${scope}-workspace-hint`} onChange={event => update({ workspace: event.target.value })} />
              <p id={`${scope}-workspace-hint`}>{t('plane.workspaceHint')}</p>
            </div>
            <fieldset className="plugin-settings-field plane-checks">
              <legend>{t('plane.projects')}</legend>
              <div className="plugin-settings-actions">
                <button type="button" disabled={!values.connectionId || !values.workspace.trim() || projectsState.busy || !run} onClick={() => void loadProjects()}>
                  {t(projectsState.busy ? 'plane.loadingProjects' : 'plane.loadProjects')}
                </button>
                {projectsState.error ? <ErrorMark message={t('plane.projectsFailed')} detail={projectsState.error} onRetry={() => void loadProjects()} /> : null}
              </div>
              {(projects || values.projects.length > 0) && (
                <div className="plane-check-row">
                  {[...(projects ?? []), ...values.projects.filter(id => !projects?.some(p => p.id === id)).map(id => ({ id, identifier: null, name: null }))].map(project => (
                    <label key={project.id} className="plugin-settings-checkbox">
                      <input type="checkbox" checked={values.projects.includes(project.id)}
                        onChange={() => update({ projects: values.projects.includes(project.id) ? values.projects.filter(id => id !== project.id) : [...values.projects, project.id] })} />
                      <span>{project.identifier ? `${project.identifier} · ${project.name ?? ''}` : project.id}</span>
                    </label>
                  ))}
                </div>
              )}
              <p>{t(values.projects.length ? 'plane.projectsSome' : 'plane.projectsAll', { count: values.projects.length })}</p>
            </fieldset>
            {num('apiPollSeconds', 'plane.apiPollSeconds', 'plane.apiPollSecondsHint')}
            {num('apiRequestsPerMinute', 'plane.apiRequestsPerMinute', 'plane.apiRequestsPerMinuteHint')}
          </>
        ) : num('pollWaitSeconds', 'plane.pollWaitSeconds', 'plane.pollWaitSecondsHint')}
        {num('maxAttempts', 'plane.maxAttempts', 'plane.maxAttemptsHint')}
      </section>

      {queries && (
        <section className="plane-settings-section" aria-labelledby={`${scope}-queries`}>
          <header className="plane-section-header"><h3 id={`${scope}-queries`}>{t('plane.queryTitle')}</h3></header>
          <div className="plugin-settings-field">
            <div className="plane-inline">
              <label className="plugin-settings-checkbox" htmlFor={`${scope}-agentQuery`}>
                <input id={`${scope}-agentQuery`} type="checkbox" aria-describedby={`${scope}-agentQuery-hint`}
                  checked={values.agentQuery} disabled={values.source !== 'api'}
                  onChange={event => update({ agentQuery: event.target.checked })} />
                <span>{t('plane.agentQuery')}</span>
              </label>
              {values.source !== 'api' ? <ErrorMark kind="unavailable" message={t('plane.agentQueryNeedsApi')} /> : null}
            </div>
            <p id={`${scope}-agentQuery-hint`}>{t('plane.agentQueryHint')}</p>
          </div>
          {values.source === 'api' ? num('indexReconcileMinutes', 'plane.indexReconcileMinutes', 'plane.indexReconcileMinutesHint') : null}
        </section>
      )}

      {writes && (
        <section className="plane-settings-section" aria-labelledby={`${scope}-writes`}>
          <header className="plane-section-header"><h3 id={`${scope}-writes`}>{t('plane.writeTitle')}</h3></header>
          <div className="plugin-settings-field">
            <div className="plane-inline">
              <label className="plugin-settings-checkbox" htmlFor={`${scope}-agentCreate`}>
                <input id={`${scope}-agentCreate`} type="checkbox" aria-describedby={`${scope}-agentCreate-hint`}
                  checked={values.agentCreate} onChange={event => update({ agentCreate: event.target.checked })} />
                <span>{t('plane.agentCreate')}</span>
              </label>
              {/* Why writes cannot work yet, from the device (saved settings only). */}
              {values.agentCreate && !dirty && status?.writes && status.writes.available === false
                ? <ErrorMark kind="unavailable" message={t('plane.writesUnavailable')} detail={status.writes.error} />
                : null}
            </div>
            <p id={`${scope}-agentCreate-hint`}>{t('plane.agentCreateHint')}</p>
          </div>
          {values.source === 'bridge' && (
            <>
              <div className="plugin-settings-field" role="group" aria-labelledby={`${scope}-writeConnection`}>
                <span id={`${scope}-writeConnection`}>{t('plane.writeConnection')}</span>
                {connections
                  ? connections.renderPicker({ connectionId: values.writeConnectionId, model: '', protocols: ['plane_api'], disabled: saving, onChange: next => update({ writeConnectionId: next.connectionId }) })
                  : <ErrorMark kind="unavailable" message={t('plane.connectionUnavailable')} />}
                <p>{t('plane.writeConnectionHint')}</p>
              </div>
              <div className="plugin-settings-field">
                <label htmlFor={`${scope}-writeWorkspace`}>{t('plane.workspace')}</label>
                <input id={`${scope}-writeWorkspace`} value={values.workspace} placeholder="acme" spellCheck={false} autoComplete="off"
                  aria-describedby={`${scope}-writeWorkspace-hint`} onChange={event => update({ workspace: event.target.value })} />
                <p id={`${scope}-writeWorkspace-hint`}>{t('plane.workspaceHint')}</p>
              </div>
            </>
          )}
        </section>
      )}

      <section className="plane-settings-section" aria-labelledby={`${scope}-rules`}>
        <header className="plane-section-header">
          <h3 id={`${scope}-rules`}>{t('plane.rules')}</h3>
          <button type="button" className="plane-add" disabled={!!editing || rules.length >= MAX_RULES}
            onClick={() => setEditing({ index: null, rule: emptyRule() })}>
            <Plus size={14} aria-hidden />{t('plane.addRule')}
          </button>
        </header>
        {editing ? (
          <PlaneRuleForm
            initial={editing.rule}
            others={rules.filter((_, i) => i !== editing.index).map(r => r.name)}
            onCancel={() => setEditing(null)}
            onDone={rule => {
              setRules(list => (editing.index === null ? [...list, rule] : list.map((r, i) => (i === editing.index ? rule : r))));
              setEditing(null);
              setSaveState({ state: 'idle' });
            }}
          />
        ) : rules.length === 0 ? (
          <p className="plugin-settings-hint">{t('plane.noRules')}</p>
        ) : (
          <ul className="plane-rules">
            {rules.map((rule, index) => (
              <li key={`${index}-${rule.name}`}>
                <label className="plugin-settings-checkbox">
                  <input type="checkbox" checked={rule.enabled} aria-label={t('plane.ruleEnabled', { name: rule.name })}
                    onChange={event => { const enabled = event.target.checked; setRules(list => list.map((r, i) => (i === index ? { ...r, enabled } : r))); setSaveState({ state: 'idle' }); }} />
                </label>
                <div className="plane-rule-summary">
                  <span className="plane-rule-name">{rule.name}</span>
                  <span className="plane-muted">
                    {rule.events.map(e => t(`plane.event.${e}` as TranslationKey)).join(', ')} → {t(rule.mode === 'task' ? 'plane.mode.task' : 'plane.mode.inbox')}{rule.once ? ` · ${t('plane.onceShort')}` : ''}
                  </span>
                </div>
                {problems.has(index) ? <ErrorMark message={t('plane.ruleInvalid')} detail={problems.get(index)!.map(p => t(p.key, p.values)).join(' · ')} announce={false} /> : null}
                <button type="button" onClick={() => setEditing({ index, rule })}>{t('plane.editRule')}</button>
                <button type="button" className="plane-remove" onClick={() => void removeRule(index)}>{t('plane.removeRule')}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="plugin-settings-actions">
        <button type="button" className="plugin-settings-save" disabled={!dirty || saving || blocked} onClick={() => void submit()}>
          {t(saving ? 'plane.saving' : 'plane.save')}
        </button>
        {dirty && blocked && !editing ? <ErrorMark kind="unavailable" message={t(badNumber ? 'plane.fixNumbers' : 'plane.fixRules')} /> : null}
        {saveState.state === 'saved' && !dirty ? <span role="status" className="plugin-settings-hint">{t('plane.saved')}</span> : null}
        {saveState.state === 'failed' ? <ErrorMark message={t('plane.saveFailed')} detail={saveState.message} onRetry={() => void submit()} /> : null}
        {dirty && !saving ? <span className="plugin-settings-hint">{t('plane.unsaved')}</span> : null}
      </div>

      <section className="plane-settings-section" aria-labelledby={`${scope}-connect`}>
        <header className="plane-section-header"><h3 id={`${scope}-connect`}>{t('plane.connect')}</h3></header>
        <p className="plugin-settings-hint">{t('plane.connectHint')}</p>
        <div className="plugin-settings-field">
          <label htmlFor={`${scope}-start`}>{t('plane.startFrom')}</label>
          <Select id={`${scope}-start`} value={startFrom} onValueChange={value => setStartFrom(value as typeof startFrom)}>
            <option value="keep">{t('plane.startFrom.keep')}</option>
            <option value="now">{t('plane.startFrom.now')}</option>
            <option value="oldest">{t(values.source === 'api' ? 'plane.startFrom.oldestApi' : 'plane.startFrom.oldest')}</option>
          </Select>
        </div>
        <div className="plugin-settings-actions">
          <button type="button" disabled={connectState.busy || dirty || !values.connectionId || !run} onClick={() => void connect()}>
            {t(connectState.busy ? 'plane.connecting' : 'plane.connectButton')}
          </button>
          {dirty ? <ErrorMark kind="unavailable" message={t('plane.saveFirst')} /> : null}
          {connectState.error ? <ErrorMark message={t('plane.connectFailed')} detail={connectState.error} onRetry={() => void connect()} /> : null}
          {connectState.done ? <span role="status" className="plugin-settings-hint">{connectState.done}</span> : null}
        </div>
      </section>

      <PlaneStatus status={status} failed={statusError} refreshing={refreshing} onRefresh={() => void refresh()} />
      <PlaneDryRun run={run ? input => action('test', input) : undefined} rules={rules.map(toJson)} />
    </div>
  );
}
