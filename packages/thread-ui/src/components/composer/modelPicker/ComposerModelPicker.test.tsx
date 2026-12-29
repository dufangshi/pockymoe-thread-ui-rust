/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelOptionDto } from '@pockymoe/shared';

import { ComposerModelPicker, type ComposerModelPickerProps } from './ComposerModelPicker';
import type { ComposerModelSwitching, HandoffSummary } from './modelPickerLogic';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const option = (model: string, displayName: string, extra: Partial<ModelOptionDto> = {}): ModelOptionDto => ({
  id: model, model, displayName, description: '', isDefault: false, hidden: false,
  supportedReasoningEfforts: [], defaultReasoningEffort: null, ...extra,
});
const codexModels = [
  option('gpt-6.1-sol', '6.1 Sol', {
    isDefault: true,
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }],
    defaultReasoningEffort: 'low',
  }),
  option('gpt-5.6-luna', '5.6 Luna', { defaultReasoningEffort: 'medium' }),
];
const claudeModels = [
  option('opus', 'Opus 5.5', {
    isDefault: true,
    defaultReasoningEffort: 'high',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }],
  }),
  option('haiku', 'Haiku 5.5'),
];
const summary: HandoffSummary = { turns: 3, estimatedTokens: 1200, resumesSession: false, text: '[Pockymoe portable history]\nTurn 1' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function switching(overrides: Partial<ComposerModelSwitching> = {}): ComposerModelSwitching {
  return {
    currentAgentId: 'codex',
    agents: [{ id: 'claude', name: 'Claude Agent' }, { id: 'codex', name: 'Codex' }],
    loadModels: vi.fn(async (agentId: string) => (agentId === 'claude' ? claudeModels : codexModels)),
    preview: vi.fn(async () => summary),
    switchTo: vi.fn(async () => {}),
    ...overrides,
  };
}

async function render(props: Partial<ComposerModelPickerProps> = {}) {
  container = document.createElement('div');
  container.className = 'thread-ui-shell';
  container.innerHTML = '<div class="composer-model-control"><button data-composer-menu-trigger="true">model</button></div>';
  document.body.appendChild(container);
  const host = container.querySelector('.composer-model-control')!;
  const holder = document.createElement('div');
  host.appendChild(holder);
  root = createRoot(holder);
  const all: ComposerModelPickerProps = {
    model: 'gpt-6.1-sol',
    modelOptions: codexModels,
    reasoningEffort: 'low',
    supportedEfforts: codexModels[0]!.supportedReasoningEfforts,
    running: false,
    liveModelSwitch: false,
    modelDisabled: false,
    effortDisabled: false,
    onUpdateSettings: vi.fn(),
    onClose: vi.fn(),
    ...props,
  };
  await act(async () => { root?.render(<ComposerModelPicker {...all} />); });
  return all;
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.model-picker-row')];
const rowNames = () => rows().map((row) => row.querySelector('.model-picker-row-name')?.textContent);
const tab = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.model-picker-agent-tab')].find((button) => button.title === name)!;
const thumb = () => document.querySelector<HTMLElement>('.model-picker-effort-thumb')!;
const key = (element: Element, name: string) => act(async () => { element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })); });
const click = (element: Element) => act(async () => { (element as HTMLElement).click(); });

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ComposerModelPicker', () => {
  const routed = [
    option('gpt', 'GPT', { upstream: { id: 'device', kind: 'oauth' } }),
    option('source-a', 'North · GPT', { upstream: { id: 'a', kind: 'connection', name: 'North' } }),
    option('source-b', 'South · GPT', { upstream: { id: 'b', kind: 'connection', name: 'South' } }),
  ];
  it('keeps distinct gateway suffixes on clipped tabs and shows the full name on selection', async () => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('model-picker-source-name') ? 56 : 0;
    });
    const names = ['研发平台统一模型服务网关华东01', '研发平台统一模型服务网关华东02'];
    const modelOptions = names.map((name, index) => option(`model-${index}`, `${name} · GPT`, {
      upstream: { id: `connection-${index}`, kind: 'connection', name },
    }));
    const props = await render({ model: 'model-0', modelOptions, source: { switching: switching() } });
    for (const name of names) {
      expect(tab(name).querySelector('.model-picker-source-name > span:last-child')?.textContent).toBe(name.slice(-4));
      await click(tab(name));
      expect(document.querySelector('.model-picker-head-name')?.textContent).toBe(name);
      expect(rowNames()).toEqual(['GPT']);
    }
    expect(props.onUpdateSettings).not.toHaveBeenCalled();
  });

  it('browses one upstream at a time, switches only on pick and keeps the agent rail reachable', async () => {
    const source = switching();
    const props = await render({ model: 'source-a', modelOptions: routed, source: { switching: source } });
    expect(tab('North').getAttribute('aria-pressed')).toBe('true');
    expect(rowNames()).toEqual(['GPT']);
    await click(tab('Native sign-in'));
    expect(rows()[0]!.getAttribute('aria-checked')).toBe('false');
    await click(tab('South'));
    expect(source.preview).not.toHaveBeenCalled();
    expect(props.onUpdateSettings).not.toHaveBeenCalled();
    await click(rows()[0]!);
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ model: 'source-b', reasoningEffort: null });
    await click(document.querySelector('.model-picker-swap')!);
    expect(tab('Claude Agent')).toBeDefined();
    await click(document.querySelector('.model-picker-swap')!);
    expect(tab('North')).toBeDefined();
  });

  it('requires an explicit stop to change the upstream of a running turn', async () => {
    const source = switching();
    const props = await render({ model: 'gpt', modelOptions: routed, running: true, source: { switching: source } });
    await key(rows()[0]!, 'ArrowRight');
    await click(rows()[0]!);
    expect(props.onUpdateSettings).not.toHaveBeenCalled();
    expect(source.switchTo).not.toHaveBeenCalled();
    await click(document.querySelector('.model-picker-stop')!);
    expect(source.switchTo).toHaveBeenCalledWith({ agentId: 'codex', model: 'source-a', reasoningEffort: null, stop: true });
  });

  it('also stops before leaving a removed upstream for native sign-in', async () => {
    const source = switching();
    const props = await render({ model: 'pmthread-332d488f-e81e-4dff-a521-128965010789-gpt', modelOptions: routed, running: true, source: { switching: source } });
    await click(rows()[0]!);
    expect(props.onUpdateSettings).not.toHaveBeenCalled();
    await click(document.querySelector('.model-picker-stop')!);
    expect(source.switchTo).toHaveBeenCalledWith({ agentId: 'codex', model: 'gpt', reasoningEffort: null, stop: true });
  });

  it('without switching shows only the current models, with no rail', async () => {
    await render();
    expect(document.querySelector('.model-picker-rail')).toBeNull();
    expect(rowNames()).toEqual(['6.1 Sol', '5.6 Luna']);
    expect(rows()[0]!.getAttribute('aria-checked')).toBe('true');
    // Effort is one compact slider row: the level beside the label, a tick per level.
    expect(document.querySelector('.model-picker-effort-label')!.textContent).toBe('Effort · low');
    expect(document.querySelectorAll('.model-picker-effort-ticks > i')).toHaveLength(2);
    expect(thumb().getAttribute('aria-valuetext')).toBe('low');
  });

  it('lists ACP Codex next to native Codex with its mark tagged and switches by agent key', async () => {
    const source = switching({ agents: [{ id: 'codex', name: 'Codex' }, { id: 'acp:codex', name: 'ACP · Codex' }] });
    await render({ source: { switching: source } });
    const acp = tab('ACP · Codex');
    expect(acp.querySelector('.thread-map-agent')?.getAttribute('data-agent')).toBe('codex');
    expect(acp.querySelector('.model-picker-agent-protocol')?.textContent).toBe('ACP');
    expect(tab('Codex').querySelector('.model-picker-agent-protocol')).toBeNull();
    await click(acp);
    await settle();
    expect(source.loadModels).toHaveBeenCalledWith('acp:codex');
    expect(document.querySelector('.model-picker-head-name')?.textContent).toBe('ACP · Codex');
  });

  it('applies a model of the same agent with its default effort', async () => {
    const props = await render({ source: { switching: switching() } });
    await click(rows()[1]!);
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ model: 'gpt-5.6-luna', reasoningEffort: 'medium' });
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('shows labelled facts from the host', async () => {
    await render({ source: { facts: (model) => (model.model === 'gpt-6.1-sol' ? { contextWindow: 1_050_000, inputUsdPerMillion: 2, outputUsdPerMillion: 10 } : null) } });
    const head = document.querySelector('.model-picker-head')!;
    expect(head.textContent).toContain('Context');
    expect(head.textContent).toContain('$/1M in · out');
    expect(rows()[0]!.textContent).toContain('1M');
    expect(rows()[0]!.textContent).toContain('$2 · $10');
    expect(rows()[0]!.getAttribute('aria-label')).toBe('6.1 Sol, 1M context, $2 in, $10 out per million tokens');
  });

  it('lists agents with the current one first and switches an idle thread on a pick', async () => {
    const source = switching();
    const props = await render({ source: { switching: source } });
    expect([...document.querySelectorAll('.model-picker-agent-tab')].map((button) => button.getAttribute('title'))).toEqual(['Codex', 'Claude Agent']);
    expect(tab('Codex').getAttribute('aria-pressed')).toBe('true');
    await click(tab('Claude Agent'));
    await settle();
    expect(source.loadModels).toHaveBeenCalledWith('claude');
    expect(rowNames()).toEqual(['Opus 5.5', 'Haiku 5.5']);
    expect(source.preview).toHaveBeenCalledWith({ agentId: 'claude', model: 'opus' });
    const note = document.querySelector('.model-picker-note')!.textContent;
    expect(note).toContain('Hands over 3 turns');
    expect(note).toContain('Resets plan, sandbox, fast mode and effort');
    // The target model's levels, its default chosen.
    expect(thumb().getAttribute('aria-valuetext')).toBe('high');
    expect(rows()[1]!.getAttribute('aria-label')).toBe('Switch to Claude Agent · Haiku 5.5');
    await click(rows()[1]!);
    await settle();
    expect(source.switchTo).toHaveBeenCalledWith({ agentId: 'claude', model: 'haiku', reasoningEffort: null, stop: false });
    expect(props.onClose).toHaveBeenCalled();
    expect(props.onUpdateSettings).not.toHaveBeenCalled();
  });

  it('offers Stop and switch while a turn runs', async () => {
    const source = switching();
    const props = await render({ running: true, source: { switching: source } });
    await click(tab('Claude Agent'));
    await settle();
    expect(document.querySelector('.model-picker-note')!.textContent).toContain('Stops the running turn first');
    await click(rows()[0]!);
    expect(source.switchTo).not.toHaveBeenCalled();
    expect(rows()[0]!.getAttribute('aria-checked')).toBe('true');
    const stop = document.querySelector<HTMLButtonElement>('.model-picker-stop')!;
    expect(stop.textContent).toContain('Stop and switch');
    expect(stop.textContent).toContain('Claude Agent · Opus 5.5');
    await click(stop);
    await settle();
    expect(source.switchTo).toHaveBeenCalledWith({ agentId: 'claude', model: 'opus', reasoningEffort: 'high', stop: true });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('keeps the picker open with the reason when a switch fails', async () => {
    const source = switching({ switchTo: vi.fn(async () => { throw new Error('clear the active goal first'); }) });
    const props = await render({ source: { switching: source } });
    await click(tab('Claude Agent'));
    await settle();
    await click(rows()[0]!);
    await settle();
    expect(props.onClose).not.toHaveBeenCalled();
    expect(document.querySelector('.model-picker-note-error')!.textContent).toContain('Did not switch');
    expect(document.querySelector('.model-picker-note-error .error-mark, .model-picker-note-error [aria-label]')).not.toBeNull();
  });

  it('says resuming a saved session and opens the history preview in place', async () => {
    const source = switching({ preview: vi.fn(async () => ({ ...summary, turns: 1, resumesSession: true })) });
    await render({ source: { switching: source } });
    await click(tab('Claude Agent'));
    await settle();
    expect(document.querySelector('.model-picker-note')!.textContent).toContain('Resumes its session · 1 new turn');
    await click(document.querySelector('.model-picker-link')!);
    expect(document.querySelector('.model-picker-preview')!.textContent).toBe(summary.text);
    expect(document.querySelector('.model-picker-preview-head')!.textContent).toContain('History for Claude Agent');
    expect(document.querySelector('.model-picker-row')).toBeNull();
    await click(document.querySelector('.model-picker-back')!);
    expect(rowNames()).toEqual(['Opus 5.5', 'Haiku 5.5']);
  });

  it('retries models that did not load', async () => {
    let fail = true;
    const source = switching({ loadModels: vi.fn(async () => { if (fail) throw new Error('offline'); return claudeModels; }) });
    await render({ source: { switching: source } });
    await click(tab('Claude Agent'));
    await settle();
    expect(document.querySelector('.model-picker-status')!.textContent).toContain('Models did not load');
    fail = false;
    await click(document.querySelector('.error-mark-button, .model-picker-status button')!);
    const retry = [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Retry'));
    if (retry) await click(retry);
    await settle();
    expect(rowNames()).toEqual(['Opus 5.5', 'Haiku 5.5']);
  });

  it('searches every agent, grouped by agent', async () => {
    const source = switching();
    await render({ source: { switching: source } });
    const search = document.querySelector<HTMLInputElement>('.model-picker-search')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, '5.5');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const groups = [...document.querySelectorAll('.model-picker-group')];
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual(['Claude Agent']);
    expect(rowNames()).toEqual(['Opus 5.5', 'Haiku 5.5']);
  });

  it('moves between agents with ←/→ from a row', async () => {
    const pending = deferred<ModelOptionDto[]>();
    const source = switching({ loadModels: vi.fn(() => pending.promise) });
    await render({ source: { switching: source } });
    await act(async () => {
      rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(tab('Claude Agent').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.model-picker-status')!.textContent).toBe('Loading models…');
    await act(async () => { pending.resolve(claudeModels); });
    await settle();
    expect(rowNames()).toEqual(['Opus 5.5', 'Haiku 5.5']);
    await act(async () => {
      rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(tab('Codex').getAttribute('aria-pressed')).toBe('true');
  });

  it('opens harness settings from the icon beside the search', async () => {
    const onOpenHarness = vi.fn();
    const props = await render({ onOpenHarness });
    const settings = document.querySelector<HTMLButtonElement>('.model-picker-bar .model-picker-settings')!;
    expect(settings.getAttribute('aria-label')).toBe('Harness settings');
    await click(settings);
    expect(props.onClose).toHaveBeenCalled();
    expect(onOpenHarness).toHaveBeenCalled();
  });

  it('says when nothing new would be handed over', async () => {
    const resumed = switching({ preview: vi.fn(async () => ({ ...summary, turns: 0, resumesSession: true })) });
    await render({ source: { switching: resumed } });
    await click(tab('Claude Agent'));
    await settle();
    expect(document.querySelector('.model-picker-note-line')!.textContent).toBe('Resumes its session · nothing new to hand over');
    expect(document.querySelector('.model-picker-link')).toBeNull();
  });

  it('says a new thread has no history to hand over', async () => {
    const fresh = switching({ preview: vi.fn(async () => ({ ...summary, turns: 0, estimatedTokens: 40 })) });
    await render({ source: { switching: fresh } });
    await click(tab('Claude Agent'));
    await settle();
    expect(document.querySelector('.model-picker-note-line')!.textContent).toBe('No history to hand over yet');
  });

  it('shows Stop and switch for a pick from search results while a turn runs', async () => {
    const source = switching();
    await render({ running: true, source: { switching: source } });
    const search = document.querySelector<HTMLInputElement>('.model-picker-search')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'haiku');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    await click(rows()[0]!);
    await settle();
    expect(search.value).toBe('');
    expect(tab('Claude Agent').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.model-picker-stop')!.textContent).toContain('Claude Agent · Haiku 5.5');
    expect(source.switchTo).not.toHaveBeenCalled();
  });

  it('applies the effort chosen for another agent with the switch', async () => {
    const source = switching();
    await render({ source: { switching: source } });
    await click(tab('Claude Agent'));
    await settle();
    await key(thumb(), 'Home');
    expect(thumb().getAttribute('aria-valuetext')).toBe('low');
    await click(rows()[0]!);
    await settle();
    expect(source.switchTo).toHaveBeenCalledWith({ agentId: 'claude', model: 'opus', reasoningEffort: 'low', stop: false });
  });

  it('offers Persistent after Ultra when the model reports it', async () => {
    const props = await render({
      reasoningEffort: 'ultra',
      supportedEfforts: ['persistent', 'ultra'].map(reasoningEffort => ({ reasoningEffort, description: '' })),
    });
    await key(thumb(), 'ArrowRight');
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ reasoningEffort: 'persistent' });
    expect(document.querySelector('.model-picker-effort-label')!.textContent).toBe('Effort · persistent');
  });

  it('changes the current effort with the arrow keys on its slider', async () => {
    const props = await render();
    await key(thumb(), 'ArrowRight');
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ reasoningEffort: 'high' });
    expect(document.querySelector('.model-picker-effort-label')!.textContent).toBe('Effort · high');
  });

  it('keeps the column header out of the scrolling list', async () => {
    await render({ source: { facts: () => ({ contextWindow: 200_000 }) } });
    const head = document.querySelector('.model-picker-head')!;
    expect(head.closest('.model-picker-list')).toBeNull();
    expect(head.textContent).toContain('Context');
  });

  it('shows the Git state in a preview as a summary, and copies the exact text', async () => {
    const git = JSON.stringify({ ahead: 2, behind: 0, branch: 'master', conflicted: [], files: [{ path: 'a.txt' }, { path: 'src/b.rs' }], head: 'abc', operation: null, stashCount: 0, truncated: false, upstream: 'origin/master' });
    const text = `[Pockymoe portable history]\nCurrent Git state:\n${git}\nTurn 1`;
    await render({ source: { switching: switching({ preview: vi.fn(async () => ({ ...summary, text })) }) } });
    await click(tab('Claude Agent'));
    await settle();
    await click(document.querySelector('.model-picker-link')!);
    const shown = document.querySelector('.model-picker-preview')!.textContent!;
    expect(shown).toContain('Branch master → origin/master · ahead 2 · behind 0');
    expect(shown).toContain('2 changed files: a.txt, src/b.rs');
    expect(shown).not.toContain('"files"');
    expect(shown).toContain('Turn 1');
  });

  describe('older models', () => {
    const many = ['claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-4-5', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6.2-luna']
      .map((id) => option(id, id));
    const older = () => document.querySelector<HTMLButtonElement>('.model-picker-older');

    it('fold into one row at the end that opens in place', async () => {
      await render({ model: 'claude-opus-5-5', modelOptions: many });
      expect(rowNames()).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5', 'gpt-6.2-sol', 'gpt-6.2-luna', 'Older models (4)']);
      expect(older()!.getAttribute('aria-expanded')).toBe('false');
      await click(older()!);
      expect(older()!.getAttribute('aria-expanded')).toBe('true');
      expect(rowNames().slice(6)).toEqual(['claude-opus-5', 'claude-opus-4-8', 'claude-sonnet-5', 'gpt-6.1-sol']);
    });

    it('are reached with the arrow keys', async () => {
      await render({ model: 'claude-opus-5-5', modelOptions: many });
      const at = () => document.activeElement?.textContent;
      await act(async () => rows()[4]!.focus());
      await key(document.activeElement!, 'ArrowDown');
      expect(document.activeElement).toBe(older());
      await click(older()!);
      await key(older()!, 'ArrowDown');
      expect(at()).toContain('claude-opus-5');
    });

    it('keep the current model in view and are all searched', async () => {
      await render({ model: 'claude-opus-4-8', modelOptions: many });
      expect(rowNames()).toContain('claude-opus-4-8');
      const search = document.querySelector<HTMLInputElement>('.model-picker-search')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, '6.1');
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(rowNames()).toEqual(['gpt-6.1-sol']);
    });
  });

  describe('permission on a phone', () => {
    const permission = () => ({ value: 'full' as const, agent: 'claude', onChange: vi.fn() });

    it('ends the sheet with the same modes and applies one', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
      const value = permission();
      await render({ permission: value });
      const modes = [...document.querySelectorAll<HTMLButtonElement>('.model-picker-permission [role=radio]')];
      expect(modes.map((mode) => mode.querySelector('b')!.textContent)).toEqual(['Full access', 'Ask first']);
      expect(modes.map((mode) => mode.getAttribute('aria-checked'))).toEqual(['true', 'false']);
      await click(modes[1]!);
      expect(value.onChange).toHaveBeenCalledExactlyOnceWith('ask');
    });

    it('is not in the desktop menu, which has its own key beside it', async () => {
      await render({ permission: permission() });
      expect(document.querySelector('.model-picker-permission')).toBeNull();
    });
  });
});
