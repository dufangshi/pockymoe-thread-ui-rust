// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThreadComposer, type ThreadComposerProps } from './ThreadComposer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement;
let draft: { prompt: string } = { prompt: '' };

const model = { id: 'opus', model: 'opus', displayName: 'Opus', description: '', isDefault: true, hidden: false, defaultReasoningEffort: 'high', supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }] };

function Harness(props: Partial<ThreadComposerProps>) {
  const [value, setValue] = useState({ prompt: '', attachments: [] as never[] });
  draft = value;
  return (
    <ThreadComposer sendShortcut="ctrlEnter" draftPrompt={value.prompt} draftAttachments={value.attachments} onDraftChange={setValue as never}
      busy={false} settingsBusy={false} compactBusy={false} error={null} model="opus" agentLabel="Claude" reasoningEffort="high" fastMode={false}
      collaborationMode="default" modelOptions={[model] as never} contextUsage={null} toolboxItems={[]} threadConnected shellAvailable={false}
      capabilities={{ controls: {}, turns: {}, branching: {}, management: {} } as never} activeView="chat" followTail onSubmit={vi.fn()} {...props as object} />
  );
}

const editor = () => host.querySelector<HTMLDivElement>('[role=textbox]')!;
const options = () => [...document.querySelectorAll('[role=option]')].map((row) => row.textContent);
const caret = (offset: number) => {
  const node = editor().firstChild ?? editor();
  document.getSelection()!.collapse(node, node === editor() ? 0 : Math.min(offset, node.textContent!.length));
};
async function render(props: Partial<ThreadComposerProps> = {}) {
  root = createRoot(host);
  await act(async () => root!.render(<Harness {...props} />));
}
async function write(text: string, composing = false) {
  await act(async () => {
    editor().focus();
    editor().textContent = text;
    caret(text.length);
    editor().dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: composing }));
  });
}
async function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  await act(async () => { editor().dispatchEvent(event); });
  return event;
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('@ mentions', () => {
  const files = [{ path: 'src/cart.js' }, { path: 'src/checkout.js' }, { path: 'package.json' }];

  it('lists files, walks them with the arrows and writes the picked path', async () => {
    const search = vi.fn(async () => files);
    await render({ onSearchFiles: search });
    await write('fix @c');
    expect(options()).toEqual([]);
    await wait(120);
    expect(search).toHaveBeenCalledExactlyOnceWith('c', expect.any(AbortSignal));
    expect(options()).toHaveLength(3);
    expect(editor().getAttribute('aria-activedescendant')).toBe(document.querySelector('[role=option]')!.id);
    expect((await press('ArrowDown')).defaultPrevented).toBe(true);
    expect(document.querySelector('[role=option][aria-selected=true]')?.textContent).toContain('checkout');
    await press('Enter');
    expect(draft.prompt).toBe('fix src/checkout.js ');
    expect(options()).toEqual([]);
  });

  it('keeps the text on Esc and stays closed until another @', async () => {
    await render({ onSearchFiles: async () => files });
    await write('@c'); await wait(120);
    await press('Escape');
    expect(options()).toEqual([]);
    expect(editor().textContent).toBe('@c');
    await wait(1_000);
    expect(draft.prompt).toBe('@c');
    await write('@ca'); await wait(120);
    expect(options()).toEqual([]);
    await write('@ca @c'); await wait(120);
    expect(options().length).toBeGreaterThan(0);
  });

  it('cancels a question the reader has typed past', async () => {
    const signals: AbortSignal[] = [];
    await render({ onSearchFiles: async (_query, signal) => { signals.push(signal); return new Promise(() => {}); } });
    await write('@c'); await wait(120);
    await write('@ca'); await wait(120);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  });

  it('never opens where the device has no search, and leaves Enter alone', async () => {
    await render({ onSearchFiles: async () => null });
    await write('@c'); await wait(120);
    expect(options()).toEqual([]);
    expect((await press('Tab')).defaultPrevented).toBe(false);
  });

  it('waits for a desktop input method to commit', async () => {
    const search = vi.fn(async () => files);
    await render({ onSearchFiles: search });
    await act(async () => { editor().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
    await write('@gou', true); await wait(200);
    expect(search).not.toHaveBeenCalled();
    await act(async () => { editor().textContent = '@购'; caret(2); editor().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '购' })); });
    await wait(200);
    expect(search).toHaveBeenCalledExactlyOnceWith('购', expect.any(AbortSignal));
  });
});

describe('earlier prompts', () => {
  const promptHistory = () => ['first', 'second'];

  it('steps back and forward and ends empty', async () => {
    await render({ promptHistory });
    const seen: string[] = [];
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown']) { await press(key); seen.push(editor().textContent!); }
    expect(seen).toEqual(['second', 'first', 'first', 'second', '']);
    expect((await press('ArrowDown')).defaultPrevented).toBe(false);
  });

  it('is not a draft until the first edit', async () => {
    await render({ promptHistory });
    await press('ArrowUp');
    await wait(1_000);
    expect(draft.prompt).toBe('');
    await write('second!');
    await wait(1_000);
    expect(draft.prompt).toBe('second!');
    expect((await press('ArrowUp')).defaultPrevented).toBe(false);
    expect(editor().textContent).toBe('second!');
  });

  it('leaves the reader\'s own text, a composition and modified arrows alone', async () => {
    await render({ promptHistory });
    await write('mine');
    expect((await press('ArrowUp')).defaultPrevented).toBe(false);
    await write('');
    expect((await press('ArrowUp', { shiftKey: true })).defaultPrevented).toBe(false);
    expect((await press('ArrowUp', { isComposing: true })).defaultPrevented).toBe(false);
    expect(editor().textContent).toBe('');
  });

  it('gives the arrows to an open list', async () => {
    await render({ promptHistory, onSearchFiles: async () => [{ path: 'a.js' }] });
    await press('/');
    await write('/');
    await press('ArrowUp');
    expect(editor().textContent).toBe('/');
  });
});

describe('commands of the composer', () => {
  const settings = { onUpdateSettings: vi.fn(), approvalMode: 'yolo' } as Partial<ThreadComposerProps>;
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-slash-row]')].map((row) => row.textContent!.match(/^\/\S*?(?=[A-Z ]|$)/)?.[0] ?? row.textContent);
  const typeCommand = async (text: string) => { await press('/'); await write('/'); if (text !== '/') await write(text); };

  it('lists only what this thread has', async () => {
    await render({ toolboxItems: [{ action: 'prompt', command: '/review', label: 'Review' }] as never });
    await typeCommand('/');
    expect(rows().join(' ')).not.toMatch(/\/(model|effort|permission|side)/);
    await act(async () => root!.unmount());
    root = null;
    await render({ ...settings, onOpenSideChat: vi.fn(), toolboxItems: [{ action: 'prompt', command: '/review', label: 'Review' }] as never });
    await typeCommand('/');
    const listed = document.querySelector('[data-composer-menu-surface]')!.textContent!;
    for (const command of ['/model', '/effort', '/side', '/review']) expect(listed).toContain(command);
  });

  it('opens the feature and takes the typed command away', async () => {
    const side = vi.fn();
    await render({ ...settings, onOpenSideChat: side, toolboxItems: [] });
    await typeCommand('/side');
    await press('Enter');
    expect(side).toHaveBeenCalledOnce();
    expect(draft.prompt).toBe('');
    await typeCommand('/model');
    await press('Enter');
    expect(document.querySelector('.model-picker')).not.toBeNull();
  });

  it('writes an agent\'s command once, without what was typed of it', async () => {
    await render({ toolboxItems: [{ action: 'prompt', command: '/review', label: 'Review' }] as never });
    await typeCommand('/rev');
    await press('Enter');
    expect(draft.prompt.trim()).toBe('/review');
  });
});

describe('beside the prompt', () => {
  it('leads from the branch to its panel, and shows nothing without one', async () => {
    const onOpen = vi.fn();
    await render({ branch: { name: 'feat/cart', worktree: 'cart-2', onOpen } });
    const line = host.querySelector<HTMLButtonElement>('.composer-branch-line')!;
    expect(line.getAttribute('aria-label')).toMatch(/feat\/cart.*cart-2|cart-2.*feat\/cart/);
    await act(async () => line.click());
    expect(onOpen).toHaveBeenCalledOnce();
    await act(async () => root!.render(<Harness branch={null} />));
    expect(host.querySelector('.composer-branch-line')).toBeNull();
  });
});
