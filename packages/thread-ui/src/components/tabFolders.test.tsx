/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { MatterWorkbench, type MatterWorkbenchOptions, type ThreadMenuContext, type ThreadRowActions, type WorkbenchThread } from './MatterWorkbench';
import { folderActivity, tabAfterClosing, type WorkbenchTabFolders } from './tabFolders';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement, root: Root, options: MatterWorkbenchOptions, mobile = false;
const tab = (key: string, extra: Partial<WorkbenchThread> = {}): WorkbenchThread => ({ key, title: key.toUpperCase(), subtitle: 'mac · App', href: `/threads/${key}`, status: 'idle', favorite: false, ...extra });
const folders = (list: Record<string, string[]>, order: string[]): WorkbenchTabFolders => ({
  list: Object.entries(list).map(([name, tabs]) => ({ key: `folder:${name}`, name, tabs })), order,
  onCreate: vi.fn(), onMove: vi.fn(), onRename: vi.fn(), onDissolve: vi.fn(),
});
function render(change: Partial<MatterWorkbenchOptions> = {}) {
  options = { ...options, ...change };
  act(() => root.render(<MatterWorkbench options={options} title="A" homeHref="/workspaces" settings={null} newThread={null} actions={null} threadMenu={null}
    connection={null} explorer={null} revealExplorer={0}><p>Conversation</p></MatterWorkbench>));
}
const strip = () => host.querySelector<HTMLElement>('.matter-thread-tabs')!;
const shown = () => [...strip().querySelectorAll('.matter-tab-title')].map(node => node.textContent);
const folderButton = (name = 'work') => strip().querySelector<HTMLButtonElement>(`[data-folder-key="folder:${name}"] > button`)!;
const menu = () => document.querySelector<HTMLElement>('.matter-tab-folder-menu');
const row = (key: string) => menu()!.querySelector<HTMLAnchorElement>(`[data-thread-key="${key}"]`)!;
const click = (node: Element | null | undefined) => act(() => (node as HTMLElement).click());
const press = (node: Element, key: string) => act(() => { node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const type = (value: string) => act(() => {
  const input = document.querySelector<HTMLInputElement>('#rename-dialog-input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const save = () => act(() => { document.querySelector('#rename-dialog-input')!.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

beforeEach(() => {
  mobile = false;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('639px') && mobile, addEventListener() {}, removeEventListener() {} }));
  setLocale('en', false);
  options = {
    threads: [], favorite: false, workspacePath: '/workspace', activeView: 'chat', terminalEnabled: true, onViewChange() {}, onToggleFavorite() {}, onSearch() {},
    notifications: [], unreadCount: 0, onReadNotifications() {}, currentKey: 'x', onNavigate: vi.fn(), onCloseTab: vi.fn(), onCloseFile: vi.fn(), onReorderOpenTabs: vi.fn(),
    openTabs: [tab('x'), tab('a', { files: [{ key: '/threads/a?file=f.ts', href: '/threads/a?file=f.ts', path: 'f.ts', name: 'f.ts' }] }), tab('a1', { rootKey: 'a', status: 'running' }), tab('b', { status: 'unread' }), tab('c'), tab('y')],
    tabFolders: folders({ work: ['a', 'b', 'c'] }, ['x', 'folder:work', 'y']),
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('a folder in the tab strip', () => {
  it('takes one place with its count and the state that needs a look first, and shows the open conversation and its files beside it only while open', () => {
    render();
    expect(shown()).toEqual(['X', 'work', 'Y']);
    expect(folderButton().querySelector('.matter-tab-folder-count')!.textContent).toBe('3');
    expect(folderButton().querySelector('.matter-status-dot')!.getAttribute('data-status')).toBe('agents-running');
    expect(folderButton().getAttribute('aria-label')).toBe('work, 3 threads · Agent threads running 1 · Completed, unread 1');
    render({ currentKey: 'a1' });
    expect(shown()).toEqual(['X', 'work', 'A · A1', 'f.ts', 'Y']);
    expect(strip().querySelector('[data-from-folder] [aria-current="page"]')).not.toBeNull();
    expect([...strip().querySelectorAll<HTMLElement>('[data-reorder-key]')].map(item => item.dataset.reorderKey)).toEqual(['x', 'folder:work', 'y']);
    render({ currentKey: 'y' });
    expect(shown()).toEqual(['X', 'work', 'Y']);
  });
  it('switches from its menu, marks the one being opened, and keeps agent threads under their conversation', () => {
    render();
    click(folderButton());
    expect([...menu()!.querySelectorAll<HTMLElement>('[data-thread-key]')].map(item => item.dataset.threadKey)).toEqual(['a', 'b', 'c']);
    expect(document.activeElement).toBe(row('a'));
    press(row('a'), 'ArrowRight');
    expect(row('a1')).not.toBeNull();
    press(row('a'), 'ArrowDown');
    expect(document.activeElement).toBe(row('a1'));
    click(row('b'));
    expect(options.onNavigate).toHaveBeenCalledWith('/threads/b');
    expect(menu()).toBeNull();
    render({ openingKey: 'b' });
    expect(folderButton().getAttribute('aria-busy')).toBe('true');
  });
  it('closes tabs from its menu without leaving it, by ×, a middle click or Delete', () => {
    render({ onCloseTab: key => render({ openTabs: options.openTabs!.filter(thread => thread.key !== key && thread.rootKey !== key) }) });
    click(folderButton());
    click(menu()!.querySelector('[aria-label="Close B"]'));
    expect(row('b')).toBeNull();
    expect(document.activeElement).toBe(row('c'));
    press(row('c'), 'Delete');
    expect(row('c')).toBeNull();
    act(() => { row('a').dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true })); });
    expect(menu()!.textContent).toContain('No threads in this folder');
    expect(shown()).toEqual(['X', 'work', 'Y']);
    press(document.activeElement!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(folderButton());
  });
  it('opens the same menu by right-click and keyboard, renames in a window and ungroups without closing anything', () => {
    render();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => { folderButton().dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    const action = (name: string) => [...menu()!.querySelectorAll('[role="menuitem"]')].find(item => item.textContent === name);
    click(action('Rename folder'));
    expect(document.querySelector<HTMLInputElement>('#rename-dialog-input')!.value).toBe('work');
    type('  ');
    save();
    expect(options.tabFolders!.onRename).not.toHaveBeenCalled();
    type(' Research ');
    save();
    expect(options.tabFolders!.onRename).toHaveBeenCalledWith('folder:work', 'Research');
    expect(document.querySelector('#rename-dialog-input')).toBeNull();
    press(folderButton(), 'ArrowDown');
    click(action('Ungroup folder'));
    expect(options.tabFolders!.onDissolve).toHaveBeenCalledWith('folder:work');
    expect(options.onCloseTab).not.toHaveBeenCalled();
  });
  it('gives its tabs the thread menu of a tab, whose close actions and folders stay within the folder', () => {
    const contexts: { key: string; context: ThreadMenuContext }[] = [];
    render({ currentKey: 'c', renderThreadMenu: (thread, context) => { if (context) contexts.push({ key: thread.key, context }); return null; } });
    const contextmenu = (node: Element) => act(() => { node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 6 })); });
    click(folderButton());
    contextmenu(row('b'));
    expect(menu()).toBeNull();
    const { key, context } = contexts.at(-1)!;
    expect(key).toBe('b');
    expect(context.returnFocus).toBe(folderButton());
    expect(context.tab!.folders).toMatchObject({ current: 'folder:work', list: [{ key: 'folder:work', name: 'work' }] });
    act(() => context.tab!.folders!.moveOut!());
    expect(options.tabFolders!.onMove).toHaveBeenCalledWith('b', null);
    act(() => context.tab!.closeOthers!());
    expect(vi.mocked(options.onCloseTab!).mock.calls).toEqual([['a'], ['c']]);
    // A tab in no folder leaves the folder's alone.
    vi.mocked(options.onCloseTab!).mockClear();
    contextmenu(strip().querySelector('a[href="/threads/x"]')!);
    act(() => contexts.at(-1)!.context.tab!.closeRight!());
    expect(vi.mocked(options.onCloseTab!).mock.calls).toEqual([['y']]);
    // A new folder is named first.
    act(() => contexts.at(-1)!.context.tab!.folders!.create());
    type('Later');
    save();
    expect(options.tabFolders!.onCreate).toHaveBeenCalledWith('Later', 'x');
  });
  it('closing the open conversation goes to its neighbour in the folder', () => {
    render({ currentKey: 'c' });
    click(strip().querySelector('[data-from-folder] .matter-tab-close'));
    expect(options.onNavigate).toHaveBeenCalledWith('/threads/b');
  });
  it('is dragged by its button among the tabs', () => {
    render();
    const items = () => [...strip().querySelectorAll<HTMLElement>('[data-reorder-key]')];
    items().forEach((item, at) => { item.getBoundingClientRect = () => new DOMRect(at * 100, 0, 100, 34); });
    const pointer = (target: EventTarget, kind: string, x: number) => act(() => {
      const event = new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: 10 });
      Object.defineProperty(event, 'pointerType', { value: 'mouse' });
      target.dispatchEvent(event);
    });
    pointer(folderButton().querySelector('.matter-tab-title')!, 'pointerdown', 150);
    pointer(window, 'pointermove', 270);
    pointer(window, 'pointerup', 270);
    expect(options.onReorderOpenTabs).toHaveBeenCalledWith(['x', 'y', 'folder:work']);
  });
});

it('a phone lists folders as sections of the open threads, the open conversation\'s unfolded, each with its own menu', () => {
  mobile = true;
  const rows: Record<string, ThreadRowActions | undefined> = {};
  options.tabFolders = folders({ work: ['a', 'b'], later: ['c'] }, ['x', 'folder:work', 'folder:later', 'y']);
  render({ currentKey: 'b', renderThreadMenu: (thread, _context, actions) => { rows[thread.key] = actions; return null; } });
  click(host.querySelector('.matter-phone-dock [aria-haspopup="dialog"]'));
  const section = (name: string) => host.querySelector<HTMLElement>(`[data-testid="open-conversations"] .matter-sheet-folder[data-folder-key="folder:${name}"]`)!;
  const toggle = (name: string) => section(name).querySelector<HTMLButtonElement>('.matter-section-heading')!;
  expect([toggle('work'), toggle('later')].map(button => button.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
  expect([...section('work').querySelectorAll('.matter-thread-row')].map(link => link.getAttribute('href'))).toEqual(['/threads/a', '/threads/b']);
  click(toggle('later'));
  expect(section('later').querySelector('a[href="/threads/c"]')).not.toBeNull();
  act(() => rows.c!.folders!.moveTo('folder:work'));
  expect(options.tabFolders!.onMove).toHaveBeenCalledWith('c', 'folder:work');
  click(section('later').querySelector('.matter-sheet-folder-more'));
  expect([...menu()!.querySelectorAll('[role="menuitem"]')].map(item => item.textContent)).toEqual(['Rename folder', 'Ungroup folder']);
});

describe('tab folder rules', () => {
  it('chooses the tab after a closed one: beside it in its folder, then one in no folder', () => {
    const open = ['x', ['a', 'b'], 'y', ['c']] as const;
    expect(['a', 'b', 'c', 'x', 'y', 'gone'].map(key => tabAfterClosing(open, key))).toEqual(['b', 'a', 'y', 'y', 'x', null]);
    expect(tabAfterClosing([['a'], ['b']], 'a')).toBe('b');
    expect(tabAfterClosing(['a'], 'a')).toBeNull();
  });
  it('marks a folder by what waits, then works, then failed', () => {
    const status = (...of: string[]) => folderActivity('F', of).status;
    expect(status('idle', 'failed', 'running', 'waiting')).toBe('waiting');
    expect(status('failed', 'running')).toBe('running');
    expect(status('unread', 'failed')).toBe('failed');
    expect(folderActivity('F', [])).toEqual({ status: 'idle', label: 'F, 0 threads' });
  });
});
