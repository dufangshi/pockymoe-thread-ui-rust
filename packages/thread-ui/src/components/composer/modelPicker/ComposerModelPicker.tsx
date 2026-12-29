import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { ArrowLeft, ArrowLeftRight, Check, ChevronRight, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import type { ModelOptionDto, ReasoningEffortDto, UpdateThreadSettingsInput } from '@pockymoe/shared';
import { translate, useI18n } from '../../../i18n';
import { AgentChip, useAgentArt } from '../../AgentChip';
import { CopyButton } from '../../copy/CopyButton';
import { ErrorMark } from '../../copy/ErrorMark';
import { useModalFocus } from '../../menu/useModalFocus';
import { isAcpAgentKey, themeAgentKey, themeAgentName } from '../../themeAgent';
import { formatCompactTokenCount } from '../../timeline/tokenFormatting';
import { ComposerMenuSurface } from '../ComposerMenuSurface';
import { ComposerSheet, useIsPhone } from '../ComposerSheet';
import { ComposerPermissionOptions } from '../ComposerPermissionMenu';
import type { PermissionMode } from '../../permission/permissionMode';
import { EffortSlider } from './EffortSlider';
import { splitOlderModels } from './modelAge';
import {
  adjacentPickerAgent,
  defaultPickerModel,
  formatContextWindow,
  formatModelPrice,
  formatUsdPerMillion,
  orderPickerAgents,
  readableHandoffText,
  searchPickerGroups,
  visiblePickerModels,
  type ComposerModelPickerSource,
  type HandoffSummary,
  type ModelFacts,
  type ModelPickerAgent,
  type PickerGroup,
} from './modelPickerLogic';

type Load<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: string };
type Pick = { agentId: string; model: string };

function SourceTabName({ name }: { name: string }) {
  const label = useRef<HTMLSpanElement>(null);
  const [split, setSplit] = useState(0);
  useEffect(() => {
    const element = label.current;
    if (!element || element.scrollHeight <= element.clientHeight) return;
    const characters = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter().segment(name), part => part.segment)
      : Array.from(name);
    const keep = /[\x20-\x7e]{5}$/.test(name) ? 5 : 4;
    setSplit(characters.slice(0, -keep).join('').length);
  }, [name]);
  return (
    <span ref={label} className="model-picker-source-name">
      {split ? <><span>{name.slice(0, split)}</span><span>{name.slice(split)}</span></> : name}
    </span>
  );
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/* Rows, the search, the effort thumb and the foot's buttons, in reading order.
   The agent rail is not in the arrow order: ←/→ move between agents. */
const ITEMS = '.model-picker-search, .model-picker-row:not([disabled]), .model-picker-effort-thumb:not([data-disabled]), .model-picker-action:not([disabled])';

export interface ComposerModelPickerProps {
  model: string | null | undefined;
  modelOptions: ModelOptionDto[];
  reasoningEffort: ReasoningEffortDto | null | undefined;
  supportedEfforts: ModelOptionDto['supportedReasoningEfforts'];
  /** A turn is running: a same-agent change applies later, another agent needs it stopped. */
  running: boolean;
  liveModelSwitch: boolean;
  modelDisabled: boolean;
  effortDisabled: boolean;
  source?: ComposerModelPickerSource | undefined;
  /** `/effort`: open with the effort slider focused. */
  startAtEffort?: boolean;
  /** On a phone the sheet ends with what the agent may do without asking. */
  permission?: { value: PermissionMode; agent: string | null; autoApproval?: boolean; onChange: (mode: PermissionMode) => void } | null;
  onUpdateSettings: (input: UpdateThreadSettingsInput) => void;
  onOpenHarness?: (() => void) | undefined;
  onClose: () => void;
}

/**
 * The composer's one model picker (docs/model-settings.md): the agents this
 * thread may move to as a rail, the agent in view's models with their facts,
 * the current model's effort, and a search across every agent. Picking a model
 * of another agent switches the thread at once (a running thread first offers
 * Stop and switch); a short note says what is handed over, with a preview.
 */
export function ComposerModelPicker(props: ComposerModelPickerProps) {
  useI18n();
  const phone = useIsPhone();
  const permissionLabel = useId();
  const switching = props.source?.switching;
  const currentAgentId = switching?.currentAgentId ?? '';
  const agents = useMemo(() => (switching ? orderPickerAgents(switching.agents, currentAgentId) : []), [switching, currentAgentId]);
  const [browseAgents, setBrowseAgents] = useState(false);
  const [browseSource, setBrowseSource] = useState<string>();
  const [view, setView] = useState(currentAgentId);
  const [query, setQuery] = useState('');
  const [loads, setLoads] = useState<Record<string, Load<ModelOptionDto[]>>>({});
  const [previews, setPreviews] = useState<Record<string, Load<HandoffSummary>>>({});
  const [pending, setPending] = useState<Pick | null>(null);
  const [busy, setBusy] = useState<Pick | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  // The effort for another agent's model, applied with the switch; null is the model's default.
  const [targetEffort, setTargetEffort] = useState<ReasoningEffortDto | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  const searching = query.trim().length > 0;
  const currentModels = useMemo(() => visiblePickerModels(props.modelOptions, props.model), [props.modelOptions, props.model]);
  const sources = [...new Map(currentModels.flatMap(({ upstream }) => upstream ? [[upstream.id, upstream] as const] : [])).values()].map((source) => ({
    ...source,
    name: source.kind === 'oauth' ? translate('chat.modelPickerOAuth') : source.name || translate('chat.modelPickerDevice'),
  }));
  const activeSource = currentModels.find((option) => option.model === props.model)?.upstream
    ?? (props.model?.startsWith('pmthread-') ? { id: props.model.slice(9, 45), kind: 'connection' as const } : sources.find((source) => source.id === 'device'));
  const sourceView = sources.find((source) => source.id === browseSource) ?? sources.find((source) => source.id === activeSource?.id) ?? sources[0];
  const sourceRail = Boolean(sourceView) && !browseAgents;
  const showRail = sourceRail || agents.length > 1;
  const otherSource = sourceRail && !searching && sourceView?.id !== activeSource?.id;
  const reconnect = (option: ModelOptionDto) => option.upstream?.id !== activeSource?.id && (option.upstream?.kind === 'connection' || activeSource?.kind === 'connection');
  const modelsOf = useCallback((agentId: string): Load<ModelOptionDto[]> | undefined => {
    if (!switching || agentId === currentAgentId) return { status: 'ready', data: currentModels };
    const load = loads[agentId];
    return load?.status === 'ready' ? { status: 'ready', data: visiblePickerModels(load.data) } : load;
  }, [switching, currentAgentId, currentModels, loads]);

  // What was asked for, so a re-render (or StrictMode's second call) never asks twice.
  const asked = useRef(new Set<string>());
  const load = useCallback((agentId: string, force = false) => {
    if (!switching || agentId === currentAgentId) return;
    const key = `models\u0000${agentId}`;
    if (asked.current.has(key) && !force) return;
    asked.current.add(key);
    setLoads((current) => ({ ...current, [agentId]: { status: 'loading' } }));
    void switching.loadModels(agentId).then(
      (data) => { if (live.current) setLoads((next) => ({ ...next, [agentId]: { status: 'ready', data } })); },
      (error) => {
        asked.current.delete(key);
        if (live.current) setLoads((next) => ({ ...next, [agentId]: { status: 'error', error: message(error) } }));
      },
    );
  }, [switching, currentAgentId]);

  // The agent in view, and every agent while searching.
  useEffect(() => { if (view) load(view); }, [view, load]);
  useEffect(() => { if (searching) for (const agent of agents) load(agent.id); }, [searching, agents, load]);

  const viewModels = sourceRail && !searching
    ? { status: 'ready' as const, data: currentModels.filter((option) => option.upstream?.id === sourceView?.id) }
    : modelsOf(view);
  const previewTarget = view !== currentAgentId && viewModels?.status === 'ready' ? (pending?.agentId === view ? pending.model : defaultPickerModel(viewModels.data)?.model ?? null) : null;
  const countHistory = useCallback((agentId: string, model: string | null, force = false) => {
    if (!switching) return;
    const key = `history\u0000${agentId}\u0000${model ?? ''}`;
    if (asked.current.has(key) && !force) return;
    asked.current.add(key);
    // Another model of the same agent keeps the last count until the new one arrives.
    setPreviews((current) => (current[agentId]?.status === 'ready' && !force ? current : { ...current, [agentId]: { status: 'loading' } }));
    void switching.preview({ agentId, model }).then(
      (data) => { if (live.current) setPreviews((next) => ({ ...next, [agentId]: { status: 'ready', data } })); },
      (error) => {
        asked.current.delete(key);
        if (live.current) setPreviews((next) => ({ ...next, [agentId]: { status: 'error', error: message(error) } }));
      },
    );
  }, [switching]);
  useEffect(() => {
    if (view !== currentAgentId && viewModels?.status === 'ready') countHistory(view, previewTarget);
  }, [view, currentAgentId, viewModels?.status, previewTarget, countHistory]);

  // A turn that ends on its own leaves nothing to stop: a pick then switches directly.
  useEffect(() => { if (!props.running) setPending(null); }, [props.running]);
  const agentName = (agentId: string) => agents.find((agent) => agent.id === agentId)?.name ?? themeAgentName(agentId);
  const changeView = (agentId: string) => {
    if (agentId !== view) {
      setPending(null);
      setTargetEffort(null);
      setOlderOpen(false);
    }
    setView(agentId);
    setShowPreview(false);
    setSwitchError(null);
  };
  const changeSource = (id: string | undefined) => {
    setBrowseSource(id);
    setQuery('');
    setPending(null);
    setSwitchError(null);
    setTargetEffort(null);
    setOlderOpen(false);
  };

  // The effort chosen for the target applies when the picked model offers it; else its default.
  const effortFor = (option: ModelOptionDto) =>
    targetEffort && option.supportedReasoningEfforts.some((entry) => entry.reasoningEffort === targetEffort)
      ? targetEffort
      : option.defaultReasoningEffort ?? null;
  const switchTo = async (agentId: string, option: ModelOptionDto, stop: boolean) => {
    if (!switching || busy) return;
    setBusy({ agentId, model: option.model });
    setSwitchError(null);
    try {
      await switching.switchTo({ agentId, model: option.model, reasoningEffort: effortFor(option), stop });
      if (live.current) props.onClose();
    } catch (error) {
      if (live.current) setSwitchError(message(error));
    } finally {
      if (live.current) setBusy(null);
    }
  };

  const pick = (agentId: string, option: ModelOptionDto) => {
    if (!switching || agentId === currentAgentId) {
      if (props.running && reconnect(option)) {
        if (!switching) return;
        if (option.upstream) changeSource(option.upstream.id);
        setBrowseAgents(false);
        changeView(currentAgentId);
        setPending({ agentId, model: option.model });
        return;
      }
      setPending(null);
      if (option.model !== props.model) {
        if (option.upstream) setBrowseSource(option.upstream.id);
        props.onUpdateSettings({ model: option.model, reasoningEffort: otherSource ? effortFor(option) : option.defaultReasoningEffort ?? null });
      }
      return;
    }
    // From search results: show that agent, so its handoff note (and Stop and switch) is in view.
    if (agentId !== view) changeView(agentId);
    if (searching) setQuery('');
    if (props.running) {
      setPending({ agentId, model: option.model });
      return;
    }
    void switchTo(agentId, option, false);
  };

  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  // Esc in a search with text clears it and keeps the picker open. The composer
  // closes its menus on Esc from a window capture listener (and a phone sheet's
  // focus trap does too); a layout effect registers this one before both.
  useLayoutEffect(() => {
    const clear = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !queryRef.current || document.activeElement !== searchRef.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setQuery('');
    };
    window.addEventListener('keydown', clear, true);
    return () => window.removeEventListener('keydown', clear, true);
  }, []);
  // The chosen model in view, not under the fold: scroll the list (never the page) to it.
  const viewReady = viewModels?.status === 'ready';
  useLayoutEffect(() => {
    const reveal = () => {
      const rail = root.current?.querySelector<HTMLElement>('.model-picker-rail');
      const selected = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (rail && selected) {
        const offset = selected.getBoundingClientRect().top - rail.getBoundingClientRect().top;
        if (offset < 0 || offset + selected.offsetHeight > rail.clientHeight) rail.scrollTop += offset - (rail.clientHeight - selected.offsetHeight) / 2;
      }
      const list = root.current?.querySelector<HTMLElement>('.model-picker-list');
      const row = list?.querySelector<HTMLElement>('.model-picker-row[aria-checked="true"]');
      // The header sits outside the list: line its columns up past the list's scrollbar.
      list?.parentElement?.style.setProperty('--model-picker-gutter', `${list ? list.offsetWidth - list.clientWidth : 0}px`);
      if (!list || !row) return;
      const head = 0;
      const top = row.offsetTop;
      if (top < list.scrollTop + head || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = Math.max(0, top - head - (list.clientHeight - head - row.offsetHeight) / 2);
      }
    };
    reveal();
    // A sheet or popover settles its size after the first paint: look again then.
    const frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [view, viewReady, showPreview, sourceRail, sourceView?.id]);
  const startAtEffort = useRef(props.startAtEffort && !phone);
  useEffect(() => {
    if (!startAtEffort.current) return;
    startAtEffort.current = false;
    // After the menu has put focus on its first item.
    const frame = requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.model-picker-effort-thumb')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);
  const focusRow = () => requestAnimationFrame(() => {
    const rows = root.current?.querySelectorAll<HTMLElement>('.model-picker-row:not([disabled])');
    const checked = root.current?.querySelector<HTMLElement>('.model-picker-row[aria-checked="true"]:not([disabled])');
    (checked ?? rows?.[0])?.focus({ preventScroll: false });
  });
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (!showRail || searching || showPreview || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const target = event.target as HTMLElement;
    // The effort chips keep ←/→; the search box keeps them once it has text.
    if (target.getAttribute('role') === 'slider' || target.getAttribute('role') === 'radio') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    if (sourceRail && sourceView) changeSource(adjacentPickerAgent(sources, sourceView.id, step));
    else changeView(adjacentPickerAgent(agents, view, step));
    if (target.classList.contains('model-picker-row')) focusRow();
  };

  const groups: PickerGroup[] = searching
    ? searchPickerGroups(
      (agents.length ? agents : [{ id: currentAgentId, name: '' }]).flatMap((agent) => {
        const loaded = modelsOf(agent.id);
        return loaded?.status === 'ready' ? [{ agent, models: loaded.data }] : [];
      }),
      query,
    )
    : [];
  useAgentArt(root, [agents, view, searching, phone, groups.length]);
  const factsOf = (option: ModelOptionDto) => props.source?.facts?.(option) ?? null;
  const shownModels = searching ? groups.flatMap((group) => group.models) : viewModels?.status === 'ready' ? viewModels.data : [];
  const showFacts = Boolean(props.source?.facts) && shownModels.some((option) => factsOf(option));
  const searchLoading = searching && agents.some((agent) => modelsOf(agent.id)?.status === 'loading');

  const row = (agentId: string, option: ModelOptionDto) => {
    const facts = factsOf(option);
    const current = agentId === currentAgentId || !switching ? option.model === props.model : false;
    const isPending = pending?.agentId === agentId && pending.model === option.model;
    const isBusy = busy?.agentId === agentId && busy.model === option.model;
    const crossAgent = Boolean(switching) && agentId !== currentAgentId;
    const name = option.displayName || option.model;
    const prefix = `${sourceView?.name} · `;
    const rowName = sourceRail && !searching && name.startsWith(prefix) ? name.slice(prefix.length) : name;
    const label = crossAgent ? translate('chat.modelPickerSwitchTo', { agent: agentName(agentId), model: option.displayName || option.model }) : option.displayName || option.model;
    return (
      <button
        key={`${agentId}\u0000${option.id}`}
        type="button"
        role="menuitemradio"
        aria-checked={current || isPending}
        aria-label={[label, describeFacts(facts)].filter(Boolean).join(', ')}
        title={option.description || undefined}
        data-pending={isPending || undefined}
        disabled={Boolean(busy) || (!crossAgent && (props.modelDisabled || (props.running && !switching && reconnect(option))))}
        className="model-picker-row"
        onClick={() => pick(agentId, option)}
      >
        <span className="model-picker-row-name">{rowName}</span>
        {showFacts ? (
          <>
            <span className="model-picker-fact">{formatContextWindow(facts?.contextWindow) ?? ''}</span>
            <span className="model-picker-fact is-price">{formatModelPrice(facts) ?? ''}</span>
          </>
        ) : null}
        <span className="model-picker-row-mark" aria-hidden="true">
          {isBusy ? <Loader2 className="request-spin" /> : current || isPending ? <Check /> : null}
        </span>
      </button>
    );
  };

  const listHead = (agent: ModelPickerAgent | null) => (
    <div className="model-picker-head" data-source={sourceRail && !searching || undefined} aria-live={agent && !searching ? 'polite' : undefined}>
      <span className="model-picker-head-agent">
        {agent ? <AgentChip agent={themeAgentKey(agent.id)} /> : null}
        <span className="model-picker-head-name" title={sourceRail && !searching ? sourceView?.name : undefined}>{sourceRail && !searching ? sourceView?.name : agent?.name ?? translate('chat.model')}</span>
      </span>
      {showFacts ? (
        <span className="model-picker-head-facts">
          <span className="model-picker-fact">{translate('chat.modelPickerContext')}</span>
          <span className="model-picker-fact is-price">{translate('chat.modelPickerPrice')}</span>
        </span>
      ) : null}
      <span className="model-picker-row-mark" />
    </div>
  );

  const viewAgent = agents.find((agent) => agent.id === view) ?? null;
  const crossView = Boolean(switching) && view !== currentAgentId && !searching;
  const preview = previews[view];

  const listed = splitOlderModels(viewModels?.status === 'ready' ? viewModels.data : [], view === currentAgentId ? props.model : pending?.model);
  let list: ReactNode;
  if (searching) {
    list = groups.length ? groups.map((group) => (
      <div key={group.agent.id} role="group" aria-label={group.agent.name || translate('chat.model')} className="model-picker-group">
        {agents.length > 1 ? (
          <div className="model-picker-group-head">
            <AgentChip agent={themeAgentKey(group.agent.id)} />
            <span>{group.agent.name}</span>
          </div>
        ) : null}
        {group.models.map((option) => row(group.agent.id, option))}
      </div>
    )) : <p className="model-picker-status">{searchLoading ? translate('chat.modelPickerLoading') : translate('chat.modelPickerEmpty')}</p>;
  } else if (viewModels?.status === 'error') {
    list = (
      <p className="model-picker-status">
        {translate('chat.modelPickerLoadFailed')}
        <ErrorMark message={viewModels.error} onRetry={() => load(view, true)} />
      </p>
    );
  } else if (viewModels?.status === 'ready') {
    list = viewModels.data.length ? <>
      {listed.shown.map((option) => row(view, option))}
      {listed.older.length ? (
        <button type="button" role="menuitem" aria-expanded={olderOpen} className="model-picker-row model-picker-older" onClick={() => setOlderOpen((open) => !open)}>
          <span className="model-picker-row-name"><ChevronRight aria-hidden="true" />{translate('chat.modelPickerOlder', { count: listed.older.length })}</span>
        </button>
      ) : null}
      {olderOpen ? listed.older.map((option) => row(view, option)) : null}
    </> : <p className="model-picker-status">{translate('chat.modelPickerEmpty')}</p>;
  } else {
    list = <p className="model-picker-status request-pulse">{translate('chat.modelPickerLoading')}</p>;
  }

  const pendingModels = pending ? modelsOf(pending.agentId) : undefined;
  const pendingOption = pending && pendingModels?.status === 'ready' ? pendingModels.data.find((option) => option.model === pending.model) : undefined;
  const handoffNote = crossView ? (
    <div className="model-picker-note">
      <p className="model-picker-note-line">
        {preview?.status === 'ready' ? (
          <span>
            {preview.data.resumesSession
              ? preview.data.turns > 0
                ? translate('chat.modelPickerResume', { count: preview.data.turns })
                : translate('chat.modelPickerResumeCurrent')
              : preview.data.turns > 0
                ? translate('chat.modelPickerHandoff', { count: preview.data.turns })
                : translate('chat.modelPickerNoHistory')}
            {preview.data.turns > 0 && preview.data.estimatedTokens > 0 ? ` · ≈${formatCompactTokenCount(preview.data.estimatedTokens)} tokens` : ''}
          </span>
        ) : preview?.status === 'error' ? (
          <span className="model-picker-note-muted">
            {translate('chat.modelPickerHandoffFailed')}
            <ErrorMark message={preview.error} onRetry={() => countHistory(view, previewTarget, true)} />
          </span>
        ) : (
          <span className="model-picker-note-muted">{translate('chat.modelPickerHandoffChecking')}</span>
        )}
        {preview?.status === 'ready' && preview.data.text && preview.data.turns > 0 ? (
          <button type="button" className="model-picker-link model-picker-action" onClick={() => setShowPreview(true)}>
            {translate('chat.modelPickerPreview')}
          </button>
        ) : null}
      </p>
      <p className="model-picker-note-muted">
        {props.running ? `${translate('chat.modelPickerStopsTurn')} · ` : ''}{translate('chat.modelPickerResets')}
      </p>
      {switchError ? (
        <p className="model-picker-note-error">
          {translate('chat.modelPickerSwitchFailed')}
          <ErrorMark message={switchError} />
        </p>
      ) : null}
    </div>
  ) : null;

  const stopButton = pending && pendingOption && props.running ? (
        <button
          type="button"
          className="model-picker-stop model-picker-action"
          disabled={Boolean(busy)}
          onClick={() => void switchTo(pending.agentId, pendingOption, true)}
        >
          {busy ? <Loader2 aria-hidden="true" className="request-spin" /> : null}
          {translate('chat.modelPickerStopAndSwitch')}
          <span className="model-picker-stop-target">{agentName(pending.agentId)} · {pendingOption.displayName || pendingOption.model}</span>
        </button>
      ) : null;
  // Another agent's target: the pending pick, else the model a pick of the agent lands on.
  const targetOption = (crossView || otherSource) && viewModels?.status === 'ready'
    ? (pendingOption ?? defaultPickerModel(viewModels.data))
    : undefined;
  const effort = searching ? null : crossView || otherSource ? (
    targetOption && targetOption.supportedReasoningEfforts.length > 0 ? (
      <EffortSlider
        key={`${view}\u0000${targetOption.model}`}
        efforts={targetOption.supportedReasoningEfforts}
        value={effortFor(targetOption)}
        defaultEffort={targetOption.defaultReasoningEffort}
        disabled={Boolean(busy)}
        onChange={setTargetEffort}
      />
    ) : null
  ) : props.supportedEfforts.length > 0 ? (
    <EffortSlider
      key={props.model ?? ''}
      efforts={props.supportedEfforts}
      value={props.reasoningEffort}
      defaultEffort={props.modelOptions.find((option) => option.model === props.model)?.defaultReasoningEffort}
      disabled={props.effortDisabled}
      onChange={(next) => props.onUpdateSettings({ reasoningEffort: next })}
    />
  ) : null;
  const sourceReload = otherSource && (sourceView?.kind === 'connection' || activeSource?.kind === 'connection');
  const sourceFork = sourceReload && currentAgentId === 'codex' && sourceView?.kind !== activeSource?.kind;
  const applies = sourceReload && (props.running || sourceFork || switchError) ? (
    <p className="model-picker-note-muted model-picker-applies">
      {props.running ? translate('chat.modelPickerSourceStop') : sourceFork ? translate('chat.modelPickerSourceFork') : null}
      {switchError ? <ErrorMark message={switchError} /> : null}
    </p>
  ) : props.running && !crossView ? (
    <p className="model-picker-note-muted model-picker-applies">
      {translate(props.liveModelSwitch ? 'chat.modelSwitchNextCall' : 'chat.modelSwitchNextTurn')}
    </p>
  ) : null;

  // The thread's own setting, so it leaves while another agent or a search is in view.
  const permission = phone && props.permission && !crossView && !searching ? (
    <section className="model-picker-permission">
      <h4 id={permissionLabel}>{translate('chat.permission')}</h4>
      <div role="radiogroup" aria-labelledby={permissionLabel}>
        <ComposerPermissionOptions role="radio" value={props.permission.value} agent={props.permission.agent} autoApproval={props.permission.autoApproval ?? false} turnRunning={props.running}
          busy={props.modelDisabled} onChange={props.permission.onChange} />
      </div>
    </section>
  ) : null;

  const column = showPreview && preview?.status === 'ready' ? (
    <div className="model-picker-column">
      <div className="model-picker-preview-head">
        <button type="button" className="model-picker-back model-picker-action" aria-label={translate('chat.modelPickerBack')} onClick={() => setShowPreview(false)}>
          <ArrowLeft aria-hidden="true" />
        </button>
        <span className="model-picker-head-name">{translate('chat.modelPickerPreviewTitle', { agent: agentName(view) })}</span>
        <CopyButton value={preview.data.text} label={translate('chat.copyAll')} className="model-picker-copy" />
      </div>
      {/* Readable Git state for people; Copy all and the agent keep the exact text. */}
      <pre className="model-picker-preview" tabIndex={0}>{readableHandoffText(preview.data.text)}</pre>
    </div>
  ) : (
    <div className="model-picker-column" data-facts={showFacts || undefined}>
      <div className="model-picker-bar">
      <label className="model-picker-search-box">
        <Search aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          className="model-picker-search"
          value={query}
          placeholder={translate('chat.modelPickerSearch')}
          aria-label={translate('chat.modelPickerSearch')}
          onChange={(event) => setQuery(event.target.value)}
          // The menu's own keys listen on the menu element, before React's bubbling
          // handlers: capture here, so Home and End move the caret.
          onKeyDownCapture={(event) => {
            if (event.key === 'Home' || event.key === 'End') event.stopPropagation();
          }}
          // ←/→ change agents only while the search is empty.
          onKeyDown={(event) => {
            if (query && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) event.stopPropagation();
          }}
        />
      </label>
      {sources.length && agents.length > 1 ? (
        <button
          type="button"
          className="model-picker-settings model-picker-action model-picker-swap"
          aria-label={translate(sourceRail ? 'chat.modelPickerSwitchHarness' : 'chat.modelPickerSwitchSource')}
          title={translate(sourceRail ? 'chat.modelPickerSwitchHarness' : 'chat.modelPickerSwitchSource')}
          onClick={() => { changeView(currentAgentId); changeSource(activeSource?.id); setBrowseAgents(sourceRail); }}
        >
          <ArrowLeftRight aria-hidden="true" />
        </button>
      ) : null}
      {props.onOpenHarness ? (
        <button
          type="button"
          className="model-picker-settings model-picker-action"
          aria-label={translate('settings.harnessSettings')}
          title={translate('settings.harnessSettings')}
          onClick={() => { props.onClose(); props.onOpenHarness?.(); }}
        >
          <SlidersHorizontal aria-hidden="true" />
        </button>
      ) : null}
      </div>
      {/* Outside the scrolling list, so it never covers a row. */}
      {searching ? (showFacts ? listHead(null) : null) : listHead(viewAgent)}
      <div className="model-picker-list">
        {list}
      </div>
    </div>
  );

  const rail = sourceRail ? (
    <div className="model-picker-rail model-picker-sources" role="group" aria-label={translate('chat.modelPickerSources')}>
      {sources.map((source) => (
        <button
          key={source.id}
          type="button"
          tabIndex={-1}
          className="model-picker-agent-tab"
          aria-pressed={sourceView?.id === source.id && !searching}
          aria-label={source.id === activeSource?.id ? `${source.name} · ${translate('chat.modelPickerCurrent')}` : source.name}
          title={source.name}
          data-current={source.id === activeSource?.id || undefined}
          onClick={() => changeSource(source.id)}
        >
          <SourceTabName key={source.name} name={source.name} />
        </button>
      ))}
    </div>
  ) : showRail ? (
    <div className="model-picker-rail" role="group" aria-label={translate('chat.modelPickerAgents')}>
      {agents.map((agent) => (
        <button
          key={agent.id}
          type="button"
          tabIndex={-1}
          className="model-picker-agent-tab"
          aria-pressed={view === agent.id && !searching}
          aria-label={agent.id === currentAgentId ? `${agent.name} · ${translate('chat.modelPickerCurrent')}` : agent.name}
          title={agent.name}
          data-current={agent.id === currentAgentId || undefined}
          onClick={() => { setQuery(''); changeView(agent.id); }}
        >
          <AgentChip agent={themeAgentKey(agent.id)} />
          {/* ACP Codex keeps the Codex mark; the tag tells it from native Codex. */}
          {isAcpAgentKey(agent.id) ? <span className="model-picker-agent-protocol" aria-hidden="true">ACP</span> : null}
        </button>
      ))}
    </div>
  ) : null;

  const body = (
    <div ref={root} className="model-picker" data-phone={phone || undefined} onKeyDown={onKeyDown}>
      {phone ? (
        <header className="model-picker-sheet-head">
          <h3 className="model-picker-sheet-title">{translate('chat.model')}</h3>
          <button type="button" className="model-picker-close" aria-label={translate('chat.modelPickerClose')} onClick={props.onClose}>
            <X aria-hidden="true" />
          </button>
        </header>
      ) : null}
      <div className="model-picker-main">
        {rail}
        {column}
      </div>
      {!showPreview && (handoffNote || effort || applies || stopButton || permission) ? (
        <div className="model-picker-foot">
          {handoffNote}
          {effort}
          {stopButton}
          {applies}
          {permission}
        </div>
      ) : null}
    </div>
  );

  if (phone) return <PhonePicker onClose={props.onClose} root={root} startAtEffort={Boolean(props.startAtEffort)}>{body}</PhonePicker>;
  return (
    <ComposerMenuSurface
      align="end"
      aria-label={translate('chat.model')}
      menu={{ onClose: props.onClose, itemSelector: ITEMS }}
      className="composer-model-menu model-picker-surface"
      data-rail={showRail || undefined}
    >
      {body}
    </ComposerMenuSurface>
  );
}

/** Phones get the picker as a bottom sheet that keeps focus inside. */
function PhonePicker({ onClose, root, startAtEffort, children }: { onClose: () => void; root: RefObject<HTMLDivElement | null>; startAtEffort: boolean; children: ReactNode }) {
  const trigger = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null));
  // The keyboard stays down until the search is tapped: focus starts on the current model.
  useModalFocus(root, true, onClose, startAtEffort ? '.model-picker-effort-thumb' : '.model-picker-row[aria-checked="true"]');
  return (
    <ComposerSheet label={translate('chat.model')} closeLabel={translate('chat.modelPickerClose')} trigger={trigger.current} onClose={onClose} className="model-picker-sheet composer-model-menu">
      {children}
    </ComposerSheet>
  );
}

function describeFacts(facts: ModelFacts | null) {
  if (!facts) return '';
  const context = formatContextWindow(facts.contextWindow);
  const input = formatUsdPerMillion(facts.inputUsdPerMillion);
  const output = formatUsdPerMillion(facts.outputUsdPerMillion);
  return [
    context ? translate('chat.modelPickerContextValue', { value: context }) : '',
    input || output ? translate('chat.modelPickerPriceValue', { input: input ?? '–', output: output ?? '–' }) : '',
  ].filter(Boolean).join(', ');
}
