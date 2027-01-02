/** @vitest-environment jsdom */
import { act, type default as React } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellNavContext, type AppShellNavContextValue } from '../app-shell/AppShellNavContext';
import { setLocale } from '../i18n';
import { setHostPlatform } from './shortcuts';
import { matchingCommands, matchingThreads, useWorkbenchPalette, type WorkbenchPalette } from './workbench/commandPalette';
import { ThreadMapDialog } from './threadMap/ThreadMapDialog';
import { canStartPhoneSidebarSwipe, MatterWorkbench, PersistentWorkbenchNavigation, PHONE_SYSTEM_EDGE_GUARD, type MatterWorkbenchOptions, type ThreadMenuContext, type WorkbenchThread } from './MatterWorkbench';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement, root: Root;
const baseOptions: MatterWorkbenchOptions = {
  threads: [], currentKey: 'local:a', favorite: false, workspacePath: '/workspace', activeView: 'chat',
  terminalEnabled: true, onViewChange: () => {}, onToggleFavorite: () => {}, onNavigate: () => {}, onSearch: () => {},
  notifications: [], unreadCount: 0, onReadNotifications: () => {},
};
let options = baseOptions;
let phoneDock = true;
let nav: Partial<AppShellNavContextValue> = {};
function render(statusActions: React.ReactNode = null, children: React.ReactNode = <p>Conversation</p>, homeHref = '/workspaces') {
  act(() => root.render(
    <AppShellNavContext.Provider value={{ phoneDock, ...nav } as AppShellNavContextValue}>
      <MatterWorkbench options={{ ...options, statusActions }} title="A" homeHref={homeHref} settings={<button aria-label="Open settings" />}
        newThread={null} actions={null} threadMenu={null} connection={null}
        deviceMonitor={<button aria-label="Device monitor" />} explorer={null} revealExplorer={0}>
        {children}
      </MatterWorkbench>
    </AppShellNavContext.Provider>,
  ));
}
const topbar = () => host.querySelector('header.matter-topbar')!;
const drawer = () => host.querySelector('aside.matter-sidebar')!;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  setLocale('en', false);
  options = baseOptions;
  phoneDock = true;
  nav = {};
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset.themeFeatures;
  vi.unstubAllGlobals();
});

it.each([true, false])('keeps device management beside the map with phone dock %s', dock => {
  phoneDock = dock;
  nav = { homeIsDevices: true, openThreadMap: vi.fn() };
  options = { ...baseOptions, onNavigate: vi.fn() };
  render(null, null, '/desktop/devices');
  const link = drawer().querySelector<HTMLAnchorElement>('.matter-drawer-foot a')!;
  expect(link.textContent).toBe('Manage devices');
  expect(link.nextElementSibling?.getAttribute('aria-label')).toBe('Thread map');
  act(() => link.click());
  expect(options.onNavigate).toHaveBeenCalledWith('/desktop/devices');
});

describe('phone top bar without the dock', () => {
  beforeEach(() => { phoneDock = false; });

  it('keeps Chat and the device monitor in the Classic top bar without a duplicate Home icon', () => {
    render();
    expect(topbar().querySelector('a[href="/workspaces"]')).toBeNull();
    expect(host.querySelector('[data-icon="home"]')).toBeNull();
    expect(topbar().querySelector('button[aria-label="Chat"]')).not.toBeNull();
    expect(topbar().querySelector('button[aria-label="Device monitor"]')).not.toBeNull();
    expect(drawer().querySelector('.matter-drawer-home')).toBeNull();
  });

  it('drops Chat from the top bar for themes with phone drawer tools and keeps the device monitor', () => {
    document.documentElement.dataset.themeFeatures = 'workbench.phoneDrawerTools';
    render();
    expect(topbar().querySelector('a[href="/workspaces"]')).toBeNull();
    expect(host.querySelector('[data-icon="home"]')).toBeNull();
    expect(topbar().querySelector('button[aria-label="Device monitor"]')).not.toBeNull();
    expect(host.querySelectorAll('button[aria-label="Device monitor"]')).toHaveLength(1);
    expect(drawer().querySelector('.matter-drawer-foot a[href="/workspaces"]')?.textContent).toBe('All workspaces');
    // No Chat button anywhere: Terminal and Files toggle back to the conversation.
    expect(host.querySelector('button[aria-label="Chat"]')).toBeNull();
    expect([...drawer().querySelectorAll('button')].some(button => button.textContent === 'Chat')).toBe(false);
    expect(topbar().querySelector('button[aria-label="Terminal"]')).not.toBeNull();
    expect(topbar().querySelector('button[aria-label="Open settings"]')).not.toBeNull();
  });

  it('keeps the workspace in the drawer and only open roots in the tab strip and switcher', () => {
    localStorage.clear();
    const open = ['a', 'b', 'c', 'd'].map(id => ({ ...thread(id), key: `local:${id}` }));
    const child = { ...thread('worker'), key: 'local:worker', rootKey: 'local:a' };
    options = { ...baseOptions, onCloseTab: vi.fn(), openTabs: [...open, child], threads: [thread('x')], workspaceThreads: [thread('a'), thread('other')] };
    render();
    expect(drawer().querySelector('[data-testid="open-conversations"]')).toBeNull();
    expect(drawer().querySelectorAll('[data-testid="workspace-threads"] .matter-thread-row')).toHaveLength(2);
    const strip = host.querySelector('nav.matter-thread-tabs[aria-label="Open threads"]')!;
    expect([...strip.querySelectorAll('.matter-group-tab')].map(tab => tab.getAttribute('href'))).toEqual(open.map(item => item.href));
    expect(strip.querySelector('.matter-tab-close')).toBeNull();
    expect(host.querySelector('.matter-open-tabs-count')?.textContent).toBe('4');
  });

  it('lets the tab count open a vertical list and closes the current tab to its neighbour', () => {
    localStorage.clear();
    const onCloseTab = vi.fn(), onNavigate = vi.fn();
    const open = [{ ...thread('a'), key: 'local:a' }, { ...thread('b'), key: 'local:b' }];
    options = { ...baseOptions, onNavigate, onCloseTab, openTabs: open, threads: [thread('x')], workspaceThreads: [thread('a'), thread('c')] };
    render();
    expect(drawer().querySelector('.matter-sidebar-heading')).toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('.matter-open-tabs-count')!.click());
    const list = host.querySelector('[role="dialog"][data-open] [data-testid="open-conversations"]')!;
    expect([...list.querySelectorAll('.matter-thread-row')].map(row => row.getAttribute('href'))).toEqual(['/threads/a', '/threads/b']);
    expect(drawer().querySelector('[data-testid="workspace-threads"]')).not.toBeNull();
    expect(drawer().querySelector('[data-testid="recent-chats"]')).toBeNull();
    expect(drawer().querySelector('.matter-sidebar-recents.is-folded')).not.toBeNull();
    act(() => list.querySelector<HTMLButtonElement>('button.matter-thread-close[aria-label="Close B"]')!.click());
    expect(onCloseTab).toHaveBeenCalledWith('local:b');
    expect(onNavigate).not.toHaveBeenCalled();
    act(() => list.querySelector<HTMLButtonElement>('button.matter-thread-close[aria-label="Close A"]')!.click());
    expect(onNavigate).toHaveBeenCalledWith('/threads/b');
  });

  it('keeps the row menu and adds a direct close button on the phone sheet', () => {
    localStorage.clear();
    const onCloseTab = vi.fn();
    const rows: Array<{ key: string; close?: () => void }> = [];
    const open = [thread('a'), { ...thread('b'), key: 'local:b' }];
    options = { ...baseOptions, onCloseTab, openTabs: open, threads: [thread('x')], workspaceThreads: [thread('a'), thread('c')],
      renderThreadMenu: (item, context, row) => { if (!context) rows.push({ key: item.key, ...(row?.close ? { close: row.close } : {}) }); return <button type="button" className="recent-thread-actions">⋯</button>; } };
    render();
    act(() => host.querySelector<HTMLButtonElement>('.matter-open-tabs-count')!.click());
    const list = host.querySelector('[data-testid="open-conversations"]')!;
    expect(list.querySelectorAll('.matter-thread-close')).toHaveLength(2);
    expect(list.querySelectorAll('.matter-thread-entry.is-closable')).toHaveLength(2);
    // The open conversations can close from either the row button or menu; the other lists cannot.
    const closable = rows.filter(row => row.close).map(row => row.key);
    expect(closable).toContain('local:b');
    expect(closable).not.toContain('c');
    act(() => list.querySelector<HTMLButtonElement>('button.matter-thread-close[aria-label="Close B"]')!.click());
    expect(onCloseTab).toHaveBeenCalledWith('local:b');
    act(() => rows.find(row => row.key === 'local:b')!.close!());
    expect(onCloseTab).toHaveBeenCalledTimes(2);
  });

  it('keeps the agent-thread count off the title line, at the end of the second', () => {
    localStorage.clear();
    const agent = (key: string) => ({ ...thread(key), rootKey: 'local:root', parentKey: 'local:root' });
    const root = { ...thread('root'), key: 'local:root' };
    options = { ...baseOptions, threads: [], workspaceThreads: [root, agent('w1'), agent('w2')] };
    render();
    const entry = drawer().querySelector('[data-testid="workspace-threads"] .matter-thread-entry')!;
    const copy = entry.querySelector('.matter-thread-copy')!;
    // The title is alone on its line; the second line holds the place of the count.
    expect(copy.children[0]!.tagName).toBe('SPAN');
    const second = copy.querySelector(':scope > small')!;
    expect(second.querySelector('.matter-agent-ghost')?.getAttribute('aria-hidden')).toBe('true');
    expect(second.querySelector('.matter-agent-ghost')?.textContent).toBe('2');
    // The real toggle stays a labelled button outside the link.
    const toggle = entry.querySelector<HTMLButtonElement>(':scope > .matter-agent-toggle')!;
    expect(toggle.getAttribute('aria-label')).toContain('2');
    expect(entry.querySelector('a .matter-agent-toggle')).toBeNull();
  });

  it('follows a live theme feature switch', async () => {
    render();
    expect(topbar().querySelector('button[aria-label="Chat"]')).not.toBeNull();
    await act(async () => { document.documentElement.dataset.themeFeatures = 'composer.richMenus workbench.phoneDrawerTools'; await Promise.resolve(); });
    expect(topbar().querySelector('button[aria-label="Chat"]')).toBeNull();
    await act(async () => { document.documentElement.dataset.themeFeatures = ''; await Promise.resolve(); });
    expect(topbar().querySelector('button[aria-label="Chat"]')).not.toBeNull();
  });
});

describe('phone files and conversation toggles', () => {
  beforeEach(() => { phoneDock = false; });
  const click = (label: string) => act(() => topbar().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click());
  const pressed = (label: string) => topbar().querySelector(`button[aria-label="${label}"]`)!.getAttribute('aria-pressed');

  it('closes Files with Chat, the button that is no longer pressed while Files covers it', () => {
    render();
    click('Toggle Explorer');
    expect(pressed('Toggle Explorer')).toBe('true');
    expect(pressed('Chat')).toBe('false');
    click('Chat');
    expect(pressed('Toggle Explorer')).toBe('false');
    expect(pressed('Chat')).toBe('true');
  });

  it('shows the terminal from over Files instead of toggling it unseen', () => {
    const onViewChange = vi.fn();
    options.onViewChange = onViewChange;
    try {
      render();
      click('Toggle Explorer');
      click('Terminal');
      expect(pressed('Toggle Explorer')).toBe('false');
      expect(onViewChange).toHaveBeenCalledWith('shell');
    } finally { options.onViewChange = () => {}; }
  });
});

const thread = (key: string, status = 'idle') => ({ key, title: key.toUpperCase(), subtitle: 'ws', href: `/threads/${key}`, status, favorite: false });
const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
/** jsdom has no Touch: a plain event carrying the touch lists the handlers read. */
function touch(target: Element, type: string, clientY: number, clientX = 100) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const touches = type === 'touchend' ? [] : [{ clientX, clientY }];
  Object.assign(event, { touches, changedTouches: [{ clientX, clientY }] });
  act(() => { target.dispatchEvent(event); });
}
function pointer(target: Element, type: string, clientX: number, clientY = 10) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
  Object.assign(event, { pointerId: 1, pointerType: 'touch' });
  act(() => { target.dispatchEvent(event); });
}

describe('one-handed phone dock', () => {
  it('offers open tabs from the dock without replacing the workspace drawer', () => {
    localStorage.clear();
    options = { ...baseOptions, openTabs: [thread('a'), thread('elsewhere')], workspaceThreads: [thread('a'), thread('unopened')] };
    render();
    act(() => host.querySelector<HTMLButtonElement>('.matter-phone-thread')!.click());
    const sheet = host.querySelector('.matter-phone-sheet[data-open]')!;
    expect(sheet.querySelector('[data-testid="open-conversations"] a[href="/threads/elsewhere"]')).not.toBeNull();
    expect(sheet.querySelector('[data-testid="open-conversations"] a[href="/threads/unopened"]')).toBeNull();
    expect(sheet.querySelector('[data-testid="sheet-workspace-threads"]')).toBeNull();
    act(() => sheet.querySelector<HTMLButtonElement>('.matter-sheet-workspace-label')!.click());
    expect(sheet.querySelector('[data-testid="sheet-workspace-threads"] a[href="/threads/unopened"]')).not.toBeNull();
    expect(drawer().querySelector('[data-testid="workspace-threads"] a[href="/threads/unopened"]')).not.toBeNull();
    expect(drawer().querySelector('[data-testid="open-conversations"]')).toBeNull();
  });

  it('starts with the workspace instead of duplicating the only open conversation', () => {
    options = { ...baseOptions, openTabs: [thread('a')], workspaceThreads: [thread('a'), thread('unopened')] };
    render();
    act(() => host.querySelector<HTMLButtonElement>('.matter-phone-thread')!.click());
    const sheet = host.querySelector('.matter-phone-sheet[data-open]')!;
    expect(sheet.querySelectorAll('a[href="/threads/a"]')).toHaveLength(1);
    expect(sheet.querySelector('a[href="/threads/unopened"]')).not.toBeNull();
  });

  it('leaves the system edge region untouched and opens from the interior', () => {
    expect(canStartPhoneSidebarSwipe(0)).toBe(false);
    expect(canStartPhoneSidebarSwipe(PHONE_SYSTEM_EDGE_GUARD)).toBe(false);
    expect(canStartPhoneSidebarSwipe(PHONE_SYSTEM_EDGE_GUARD + 1)).toBe(true);
  });

  it('keeps only status in the top bar and moves navigation to the bottom', () => {
    options = { ...baseOptions, threads: [thread('a'), thread('b', 'running'), thread('c', 'running')], unreadCount: 2 };
    render();
    expect(topbar().classList.contains('is-status-only')).toBe(true);
    expect(topbar().querySelector('button[aria-label="Device monitor"]')).not.toBeNull();
    expect(topbar().querySelector('button[aria-label="Notifications"]')).not.toBeNull();
    expect(topbar().querySelector('.matter-running-chip')?.getAttribute('aria-label')).toBe('2 threads are running on this account. Show them');
    for (const label of ['Chat', 'Terminal', 'Toggle Explorer', 'Open settings', 'Go back']) {
      expect(topbar().querySelector(`button[aria-label="${label}"]`)).toBeNull();
    }
    expect(host.querySelector('.matter-tabs-row')).toBeNull();
    const dock = host.querySelector('nav.matter-phone-dock')!;
    expect(dock.querySelector('button[aria-label="Chat"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(dock.querySelector('.matter-phone-thread-title')?.textContent).toBe('A');
  });

  it('shows usage windows in the status bar', () => {
    options = { ...baseOptions, subscriptionUsage: {
      provider: 'codex', authKind: 'subscription', observedAt: new Date().toISOString(), stale: false,
      windows: [{ id: 'primary', durationMinutes: 300, label: '5h', usedPercent: 40, resetsAt: null }],
    } };
    render();
    expect(topbar().querySelector('.matter-topbar-usage .thread-subscription-usage')?.textContent).toContain('5h');
    phoneDock = false;
    render();
    expect(topbar().querySelector('.thread-subscription-usage')).toBeNull();
  });

  it('switches views from the dock', () => {
    const onViewChange = vi.fn();
    options = { ...baseOptions, onViewChange };
    render();
    act(() => button('Terminal')!.click());
    expect(onViewChange).toHaveBeenCalledWith('shell');
    act(() => button('Toggle Explorer')!.click());
    expect(host.querySelector('aside.matter-explorer')).not.toBeNull();
    expect(button('Toggle Explorer')!.getAttribute('aria-pressed')).toBe('true');
    act(() => button('Chat')!.click());
    expect(host.querySelector('aside.matter-explorer')).toBeNull();
  });

  it('opens the thread sheet from the thread button and navigates from it', () => {
    const onNavigate = vi.fn();
    options = { ...baseOptions, onNavigate, threads: [thread('a'), thread('b', 'unread')], workspaceThreads: [thread('a'), thread('b', 'unread')] };
    render();
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!;
    expect(sheet.hasAttribute('data-open')).toBe(false);
    act(() => host.querySelector<HTMLButtonElement>('.matter-phone-thread')!.click());
    expect(sheet.hasAttribute('data-open')).toBe(true);
    // Unread threads come before idle ones.
    expect([...sheet.querySelectorAll('.matter-thread-row')].map(row => row.textContent)).toEqual(['B', 'A']);
    act(() => sheet.querySelector<HTMLAnchorElement>('a[href="/threads/b"]')!.click());
    expect(onNavigate).toHaveBeenCalledWith('/threads/b');
    expect(sheet.hasAttribute('data-open')).toBe(false);
  });

  it("lists a workspace's threads on its own page, with no thread marked in the dock", () => {
    const onNavigate = vi.fn();
    options = { ...baseOptions, emptyWorkspace: true, currentKey: '', onNavigate, workspaceThreads: [thread('a'), thread('b', 'unread')] };
    render();
    const list = host.querySelector('[data-testid="workspace-home-threads"]')!;
    // The workspace is named once, so its rows carry no subtitle.
    expect([...list.querySelectorAll('.matter-thread-row')].map(row => row.textContent)).toEqual(['A', 'B']);
    expect(host.querySelector('.matter-phone-thread .matter-status-dot')).toBeNull();
    act(() => list.querySelector<HTMLAnchorElement>('a[href="/threads/b"]')!.click());
    expect(onNavigate).toHaveBeenCalledWith('/threads/b');
  });

  it('counts every agent thread of a conversation in its row, closed ones too, and names how many run', () => {
    const agent = (key: string, status: string, closedAt: string | null = null) => ({ ...thread(key, status), rootKey: 'root', parentKey: 'root', closedAt });
    options = { ...baseOptions, currentKey: 'root', workspaceThreads: [thread('root'), agent('w1', 'idle', '2026-11-01'), agent('w2', 'idle', '2026-11-02'), agent('w3', 'running')] };
    render();
    const toggle = host.querySelector<HTMLButtonElement>('section.matter-phone-sheet[aria-label="Threads"] .matter-agent-toggle')!;
    expect(toggle.textContent).toBe('3');
    expect(toggle.getAttribute('aria-label')).toBe('ROOT: 3 agent threads, 1 running');
    expect(toggle.title).toBe('ROOT: 3 agent threads, 1 running');
    expect(toggle.hasAttribute('data-running')).toBe(true);
    // All closed: the number stays, nothing runs.
    options = { ...baseOptions, currentKey: 'root', workspaceThreads: [thread('root'), agent('w1', 'idle', '2026-11-01'), agent('w2', 'idle', '2026-11-02')] };
    render();
    const closed = host.querySelector<HTMLButtonElement>('section.matter-phone-sheet[aria-label="Threads"] .matter-agent-toggle')!;
    expect(closed.textContent).toBe('2');
    expect(closed.getAttribute('aria-label')).toBe('ROOT: 2 agent threads');
    expect(closed.hasAttribute('data-running')).toBe(false);
  });

  it('lists the current thread first in the sheet, then by attention', () => {
    options = { ...baseOptions, currentKey: 'c', workspaceThreads: [thread('a'), thread('b', 'running'), thread('c')] };
    render();
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!;
    expect([...sheet.querySelectorAll('.matter-thread-row')].map(row => row.textContent)).toEqual(['C', 'B', 'A']);
  });

  it('opens a drawer with no heading row and ordered shortcuts, without a Home or Files button', () => {
    const onReorderShortcuts = vi.fn();
    options = { ...baseOptions, onReorderShortcuts, threads: [
      { ...thread('a'), favorite: true }, { ...thread('b'), favorite: true, shortcutOrder: 0 }, thread('c'),
    ] };
    render();
    const drawer = host.querySelector('aside.matter-sidebar')!;
    expect(drawer.querySelector('.matter-sidebar-heading')).toBeNull();
    expect(drawer.querySelector('button[aria-label="Open Explorer"]')).toBeNull();
    expect(drawer.querySelector('.matter-drawer-foot a')?.textContent).toBe('All workspaces');
    expect(host.querySelector('[data-icon="home"]')).toBeNull();
    // Shortcuts start folded and need no reorder hint.
    const shortcuts = drawer.querySelector<HTMLButtonElement>('button.matter-section-heading')!;
    expect(shortcuts.getAttribute('aria-expanded')).toBe('false');
    act(() => shortcuts.click());
    expect([...drawer.querySelectorAll('[data-testid="shortcuts"] [data-shortcut]')].map(row => row.getAttribute('data-shortcut'))).toEqual(['b', 'a']);
    expect(drawer.querySelector('.matter-shortcut-hint')).toBeNull();
    expect(drawer.querySelector('.matter-sidebar-footer')).toBeNull();
  });

  it("lists this workspace's threads above the recent ones from elsewhere", () => {
    options = { ...baseOptions, threads: [thread('a'), thread('x'), thread('y')], workspaceThreads: [thread('a'), thread('b')] };
    render();
    const sidebar = host.querySelector('aside.matter-sidebar')!;
    const keys = (id: string) => [...sidebar.querySelectorAll(`[data-testid="${id}"] .matter-thread-row`)].map(row => row.getAttribute('href'));
    expect(sidebar.querySelector('.matter-sidebar-upper [data-testid="workspace-threads"]')).not.toBeNull();
    expect(keys('workspace-threads')).toEqual([thread('a').href, thread('b').href]);
    expect(keys('recent-chats')).toEqual([thread('x').href, thread('y').href]);
  });

  it('does not switch threads with a sideways swipe on the dock', () => {
    const onNavigate = vi.fn();
    options = { ...baseOptions, currentKey: 'b', onNavigate, workspaceThreads: [thread('a'), thread('b'), thread('c')] };
    render();
    const chip = host.querySelector('.matter-phone-thread')!;
    pointer(chip, 'pointerdown', 200);
    pointer(chip, 'pointermove', 140);
    pointer(chip, 'pointerup', 120);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(host.querySelector('.matter-phone-thread-dots')).toBeNull();
  });

  it('keeps the moved actions mounted in the More sheet', () => {
    render(<button aria-label="Automations" />);
    const more = host.querySelector('section.matter-phone-sheet[aria-label="More actions"]')!;
    expect(more.querySelector('button[aria-label="Open settings"]')).not.toBeNull();
    expect(more.querySelector('button[aria-label="Automations"]')).not.toBeNull();
    expect(more.querySelector('[data-icon="home"]')).toBeNull();
    expect(more.hasAttribute('inert')).toBe(true);
    act(() => button('More actions')!.click());
    expect(more.hasAttribute('data-open')).toBe(true);
    expect(more.hasAttribute('inert')).toBe(false);
  });

  it('hides the More sheet behind a modal dialog but keeps it for popovers', () => {
    vi.useFakeTimers();
    render(<><button aria-label="Split" aria-haspopup="dialog" aria-expanded="false" /><button aria-label="Settings dialog" data-slot="dialog-trigger" aria-expanded="false" /></>);
    const more = host.querySelector('section.matter-phone-sheet[aria-label="More actions"]')!;
    act(() => button('More actions')!.click());
    act(() => { button('Split')!.click(); vi.runAllTimers(); });
    expect(more.hasAttribute('data-open')).toBe(true);
    act(() => { button('Settings dialog')!.click(); vi.runAllTimers(); });
    expect(more.hasAttribute('data-open')).toBe(false);
    vi.useRealTimers();
  });

  it('opens the thread sheet with a swipe up on the composer, not with a sideways one', () => {
    render(null, <div className="thread-graph-composer-host"><div role="textbox" aria-label="Prompt" /></div>);
    const prompt = host.querySelector('[aria-label="Prompt"]')!;
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!;
    touch(prompt, 'touchstart', 500);
    touch(prompt, 'touchend', 480, 200);
    expect(sheet.hasAttribute('data-open')).toBe(false);
    touch(prompt, 'touchstart', 500);
    touch(prompt, 'touchend', 430);
    expect(sheet.hasAttribute('data-open')).toBe(true);
  });

  it('mirrors the layout for the left hand and switches hands from More', () => {
    const setPhoneHand = vi.fn();
    nav = { phoneHand: 'left', setPhoneHand };
    render();
    expect(host.querySelector('.matter-workbench')!.classList.contains('is-left-handed')).toBe(true);
    const more = host.querySelector('section.matter-phone-sheet[aria-label="More actions"]')!;
    const toggle = [...more.querySelectorAll('button')].find(item => item.textContent === 'Left-handed')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    act(() => toggle.click());
    expect(setPhoneHand).toHaveBeenCalledWith('right');
    nav = { phoneHand: 'right', setPhoneHand };
    render();
    expect(host.querySelector('.matter-workbench')!.classList.contains('is-left-handed')).toBe(false);
  });

  it('counts the account\'s running threads and opens them, then finished unread ones', () => {
    options = {
      ...baseOptions,
      threads: [thread('a', 'running'), thread('b', 'unread'), thread('c'), thread('e', 'unread')],
      // A thread never opened, on another device, one already listed, and the
      // one finished thread the host knows was read before (e was never opened).
      activeThreads: [{ ...thread('d', 'running'), key: 'mac:d', title: 'D elsewhere' }, thread('a', 'running'), thread('b', 'unread')],
    };
    render();
    const chip = topbar().querySelector<HTMLButtonElement>('.matter-running-chip')!;
    expect(chip.textContent).toContain('2');
    expect(chip.getAttribute('aria-label')).toBe('2 threads are running on this account. Show them');
    act(() => chip.click());
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Running threads"]')!;
    expect(sheet.hasAttribute('data-open')).toBe(true);
    const sections = [...sheet.querySelectorAll('h3')].map(heading => heading.textContent);
    expect(sections).toEqual(['Running 2', 'Finished, not read yet 1']);
    const rows = [...sheet.querySelectorAll('.matter-thread-row .matter-thread-copy > span')].map(row => row.textContent);
    expect(rows).toEqual(['A', 'D elsewhere', 'B']);
    expect(host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!.hasAttribute('data-open')).toBe(false);
    act(() => [...sheet.querySelectorAll('button')].find(item => item.textContent === 'All threads')!.click());
    expect(sheet.hasAttribute('data-open')).toBe(false);
    expect(host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!.hasAttribute('data-open')).toBe(true);
  });

  it('lists running and unread agent threads inside their conversations, counting conversations', () => {
    const agent = (key: string, status: string) => ({ ...thread(key, status), rootKey: 'root', parentKey: 'root' });
    options = {
      ...baseOptions,
      threads: [thread('x')],
      activeThreads: [agent('w1', 'running'), agent('w2', 'running'), thread('solo', 'running'), thread('root'), agent('w3', 'unread')],
    };
    render();
    const chip = topbar().querySelector<HTMLButtonElement>('.matter-running-chip')!;
    expect(chip.getAttribute('aria-label')).toBe('2 threads are running on this account. Show them');
    act(() => chip.click());
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Running threads"]')!;
    expect([...sheet.querySelectorAll('h3')].map(heading => heading.textContent)).toEqual(['Running 2', 'Finished, not read yet 1']);
    const [running, unread] = [...sheet.querySelectorAll('.matter-thread-section')];
    // The root leads its group (its dot says its agent threads run); the agents fold under it.
    expect([...running!.querySelectorAll(':scope > div > .matter-thread-entry .matter-thread-copy > span')].map(row => row.textContent)).toEqual(['ROOT', 'SOLO']);
    // The count is a small toggle in the root's row; the agents open under it on demand.
    const toggle = running!.querySelector<HTMLButtonElement>('.matter-agent-toggle')!;
    expect(toggle.textContent).toBe('2');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(running!.querySelector('.matter-agent-children')).toBeNull();
    act(() => toggle.click());
    expect([...running!.querySelectorAll('.matter-agent-children .matter-thread-copy > span')].map(row => row.textContent)).toEqual(['W1', 'W2']);
    expect(running!.querySelector('.matter-status-dot')?.getAttribute('data-status')).toBe('agents-running');
    expect([...unread!.querySelectorAll(':scope > div > .matter-thread-entry .matter-thread-copy > span')].map(row => row.textContent)).toEqual(['ROOT']);
  });

  it('lists an agent thread\'s notifications under its conversation', () => {
    const at = (minute: number) => `2026-10-16T10:${String(minute).padStart(2, '0')}:00Z`;
    options = { ...baseOptions, unreadCount: 3, notifications: [
      { id: 'n1', title: 'Worker done', href: '/threads/w1', occurredAt: at(3), threadKey: 'w1', rootKey: 'r', rootTitle: 'Main task', rootHref: '/threads/r' },
      { id: 'n2', title: 'Other done', href: '/threads/o', occurredAt: at(2), threadKey: 'o' },
      { id: 'n3', title: 'Helper done', href: '/threads/w2', occurredAt: at(1), threadKey: 'w2', rootKey: 'r', rootTitle: 'Main task', rootHref: '/threads/r' },
    ] };
    render();
    act(() => button('Notifications')!.click());
    // On a phone the list is a bottom sheet's content (UI §4).
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Notifications"]')!;
    expect(sheet.hasAttribute('data-open')).toBe(true);
    expect(sheet.querySelector('.matter-phone-sheet-close')?.getAttribute('aria-label')).toBe('Close');
    const panel = sheet.querySelector('.matter-notifications')!;
    const group = panel.querySelector('.matter-notification-group')!;
    expect(group.querySelector('.matter-notification-root')?.textContent).toBe('Main task');
    expect([...group.querySelectorAll(':scope > a:not(.matter-notification-root)')].map(item => item.textContent?.slice(0, 11))).toEqual(['Worker done', 'Helper done']);
    expect([...panel.querySelectorAll(':scope > a')].map(item => item.textContent?.slice(0, 10))).toEqual(['Other done']);
  });

  it('counts and lists what waits for the reader, on the chip and above the bell\'s notices', () => {
    options = { ...baseOptions, threads: [thread('a', 'waiting'), thread('b', 'running'), thread('c')],
      activeThreads: [{ ...thread('w', 'waiting'), rootKey: 'c', parentKey: 'c' }], notifications: [
        { id: 'n1', title: 'A asks', href: '/threads/a', occurredAt: '2026-10-16T10:00:00Z', threadKey: 'a', status: 'waiting' },
        { id: 'n2', title: 'C done', href: '/threads/c', occurredAt: '2026-10-16T09:00:00Z', threadKey: 'c', status: 'unread' },
      ] };
    render();
    const chip = topbar().querySelector<HTMLButtonElement>('.matter-running-chip')!;
    // A conversation is either waiting or working, never counted twice.
    expect(chip.getAttribute('data-waiting')).toBe('true');
    expect([...chip.querySelectorAll('.matter-status-dot')].map(mark => mark.getAttribute('data-status'))).toEqual(['waiting', 'running']);
    act(() => button('Notifications')!.click());
    const panel = host.querySelector('.matter-notifications')!;
    const rows = [...panel.querySelectorAll('a:not(.matter-notification-root)')].map(row => row.textContent);
    // The request's own notice would only repeat what is listed as it stands.
    expect(rows.slice(0, 2)).toEqual(['AWaiting for you', 'WWaiting for you']);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toContain('C done');
    expect(panel.querySelector('.matter-notification-root')!.textContent).toBe('C');
    options = { ...baseOptions, threads: [thread('a')] };
    render();
    expect(host.querySelector('.matter-notifications')!.textContent).toContain('All caught up');
  });

  it('keeps notifications on the bell, out of the thread sheet', () => {
    options = { ...baseOptions, unreadCount: 1, notifications: [{ id: 'n1', title: 'Build finished', href: '/threads/x', occurredAt: '2026-10-16T10:00:00Z' }] };
    render();
    const sheet = host.querySelector('section.matter-phone-sheet[aria-label="Threads"]')!;
    expect(sheet.textContent).not.toContain('Build finished');
    expect(button('Notifications')).not.toBeNull();
  });

  it('opens the thread map from More and from the drawer when the host has one', () => {
    const openThreadMap = vi.fn();
    nav = { openThreadMap };
    render();
    const more = host.querySelector('section.matter-phone-sheet[aria-label="More actions"]')!;
    act(() => button('More actions')!.click());
    act(() => [...more.querySelectorAll('button')].find(item => item.textContent === 'Thread map')!.click());
    expect(openThreadMap).toHaveBeenCalledTimes(1);
    expect(more.hasAttribute('data-open')).toBe(false);
    // The drawer's thread map is in its foot row, under the thumb.
    const map = drawer().querySelector<HTMLButtonElement>('.matter-drawer-foot button[aria-label="Thread map"]')!;
    expect(drawer().lastElementChild).toBe(map.parentElement);
    act(() => map.click());
    expect(openThreadMap).toHaveBeenCalledTimes(2);
    nav = {};
    render();
    expect(host.textContent).not.toContain('Thread map');
  });

  it('brings the dock back only after the tap that moved focus has clicked', () => {
    vi.useFakeTimers();
    try {
      render(null, <><div role="textbox" contentEditable aria-label="Prompt" /><button aria-label="Send" /></>);
      const workbench = host.querySelector('.matter-workbench')!;
      act(() => host.querySelector<HTMLElement>('[aria-label="Prompt"]')!.focus());
      expect(workbench.classList.contains('is-typing')).toBe(true);
      // The tap's mousedown moves focus; the row must not return before its click.
      act(() => { button('Send')!.focus(); vi.advanceTimersByTime(50); });
      expect(workbench.classList.contains('is-typing')).toBe(true);
      act(() => { button('Send')!.click(); vi.advanceTimersByTime(1); });
      expect(workbench.classList.contains('is-typing')).toBe(false);
      // Without a click (the keyboard's own close button) it returns shortly after.
      act(() => host.querySelector<HTMLElement>('[aria-label="Prompt"]')!.focus());
      act(() => { (document.activeElement as HTMLElement).blur(); vi.advanceTimersByTime(50); });
      expect(workbench.classList.contains('is-typing')).toBe(true);
      act(() => { vi.advanceTimersByTime(500); });
      expect(workbench.classList.contains('is-typing')).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('pulls the workspace drawer in from the left part of the page and pushes it back', () => {
    render(null, <p>Conversation</p>);
    const page = host.querySelector('main p')!;
    const drawer = host.querySelector('aside.matter-sidebar')!;
    // The right side is left alone.
    touch(page, 'touchstart', 300, 700);
    touch(page, 'touchmove', 302, 800);
    touch(page, 'touchend', 302, 800);
    expect(drawer.classList.contains('is-open')).toBe(false);
    touch(page, 'touchstart', 300, PHONE_SYSTEM_EDGE_GUARD);
    touch(page, 'touchmove', 302, PHONE_SYSTEM_EDGE_GUARD + 80);
    touch(page, 'touchend', 302, PHONE_SYSTEM_EDGE_GUARD + 80);
    expect(drawer.classList.contains('is-open')).toBe(false);
    touch(page, 'touchstart', 300, 40);
    touch(page, 'touchmove', 302, 70);
    expect(drawer.hasAttribute('data-dragging')).toBe(true);
    touch(page, 'touchmove', 304, 200);
    touch(page, 'touchend', 304, 200);
    expect(drawer.classList.contains('is-open')).toBe(true);
    expect(drawer.hasAttribute('data-dragging')).toBe(false);
    const scrim = host.querySelector('.matter-sidebar-scrim')!;
    touch(scrim, 'touchstart', 300, 320);
    touch(scrim, 'touchmove', 300, 280);
    touch(scrim, 'touchmove', 300, 150);
    touch(scrim, 'touchend', 300, 150);
    expect(drawer.classList.contains('is-open')).toBe(false);
  });

  it('leaves vertical scrolling and the bottom panel to themselves', () => {
    render(null, <><p>Conversation</p><div className="thread-graph-composer-host"><div role="textbox" aria-label="Prompt" /></div></>);
    const drawer = host.querySelector('aside.matter-sidebar')!;
    const page = host.querySelector('main p')!;
    touch(page, 'touchstart', 300, 40);
    touch(page, 'touchmove', 380, 60);
    touch(page, 'touchmove', 460, 200);
    touch(page, 'touchend', 460, 200);
    expect(drawer.classList.contains('is-open')).toBe(false);
    const prompt = host.querySelector('[aria-label="Prompt"]')!;
    touch(prompt, 'touchstart', 600, 40);
    touch(prompt, 'touchmove', 602, 200);
    touch(prompt, 'touchend', 602, 200);
    expect(drawer.classList.contains('is-open')).toBe(false);
  });

  it('starts from the current focus when the dock comes back', () => {
    render(null, <div role="textbox" contentEditable aria-label="Prompt" />);
    act(() => host.querySelector<HTMLElement>('[aria-label="Prompt"]')!.focus());
    expect(host.querySelector('.matter-workbench')!.classList.contains('is-typing')).toBe(true);
    phoneDock = false;
    render(null, <div role="textbox" contentEditable aria-label="Prompt" />);
    act(() => (document.activeElement as HTMLElement).blur());
    phoneDock = true;
    render(null, <div role="textbox" contentEditable aria-label="Prompt" />);
    expect(host.querySelector('.matter-workbench')!.classList.contains('is-typing')).toBe(false);
  });

  it('hides the dock while a field in the conversation has focus', () => {
    act(() => root.render(
      <MatterWorkbench options={options} title="A" settings={null} newThread={null} actions={null} threadMenu={null} connection={null} explorer={null} revealExplorer={0}>
        <div role="textbox" contentEditable aria-label="Prompt" />
      </MatterWorkbench>,
    ));
    const workbench = host.querySelector('.matter-workbench')!;
    act(() => host.querySelector<HTMLElement>('[aria-label="Prompt"]')!.focus());
    expect(workbench.classList.contains('is-typing')).toBe(true);
  });
});

describe('icon hooks', () => {
  it('names each chrome icon with a neutral data-icon for theme packs', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    render();
    const icon = (selector: string) => host.querySelector(selector)?.querySelector('svg')?.getAttribute('data-icon');
    expect(icon('.matter-nav-strip > button[aria-expanded]')).toBe('sidebar');
    expect(icon('button[aria-label="Go back"]')).toBe('back');
    expect(icon('button[aria-label="Go forward"]')).toBe('forward');
    // On the desktop the rail's brand is the way home; the tabs row starts with search.
    expect(host.querySelector('.matter-rail a.matter-brand')?.getAttribute('href')).toBe('/workspaces');
    expect(host.querySelector('header.matter-topbar')).toBeNull();
    expect(host.querySelector('.matter-tabs-row .matter-tabs-search .matter-search-trigger')).not.toBeNull();
    expect(icon('.matter-search-trigger')).toBe('search');
    expect(icon('button[aria-label="Notifications"]')).toBe('notifications');
    expect(icon('.matter-rail button[aria-label="Chat"]')).toBe('chat');
    expect(icon('.matter-rail button[aria-label="Terminal"]')).toBe('terminal');
    expect(icon('.matter-rail button[aria-label="Toggle Explorer"]')).toBe('explorer');
    expect(host.querySelector('.matter-rail button[aria-label="Thread map"]')).toBeNull();
    nav = { openThreadMap: () => {} };
    render();
    expect(icon('.matter-rail button[aria-label="Thread map"]')).toBe('thread-map');
    expect(icon('.matter-toolbar-toggle')).toBe('thread-tools');
    // The hook is an attribute only: Classic renders the same lucide glyph.
    expect(host.querySelector('[data-icon="back"]')?.classList.contains('lucide')).toBe(true);
  });
});

describe('search key', () => {
  // Mod+F (docs/ui-principles.md §19): ⌘F on a Mac, Ctrl+F elsewhere.
  let onSearch: ReturnType<typeof vi.fn>, field: HTMLTextAreaElement;
  const press = (target: Element, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'f', ...init });
    act(() => { target.dispatchEvent(event); });
    return event.defaultPrevented;
  };
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    onSearch = vi.fn();
    options = { ...baseOptions, onSearch };
    render(null, <textarea aria-label="Prompt" />);
    field = host.querySelector('textarea')!;
  });
  afterEach(() => setHostPlatform(null));

  it.each(['win32', 'darwin'])('find targets the open thread map before the conversation on %s', platform => {
    setHostPlatform(platform);
    const modifier = platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
    render(null, <ThreadMapDialog open onOpenChange={vi.fn()} devices={[]} onOpen={vi.fn()} filterText="report" />);
    const dialog = document.querySelector<HTMLElement>('.thread-map-dialog')!;
    const filter = dialog.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(press(dialog, { ...modifier, shiftKey: true })).toBe(false);
    expect(press(dialog, { ...modifier, isComposing: true })).toBe(false);
    expect(press(dialog, modifier)).toBe(true);
    expect(document.activeElement).toBe(filter);
    filter.setSelectionRange(3, 3);
    expect(press(filter, modifier)).toBe(true);
    expect([filter.selectionStart, filter.selectionEnd]).toEqual([0, 6]);
    expect(onSearch).not.toHaveBeenCalled();
    render(null, <textarea />);
    expect(press(host.querySelector('textarea')!, modifier)).toBe(true);
    expect(onSearch).toHaveBeenCalledOnce();
  });

  it('opens the search with Ctrl+F on Windows and Linux, and names that key on the button', () => {
    setHostPlatform('win32');
    render(null, <textarea aria-label="Prompt" />);
    expect(press(field, { ctrlKey: true })).toBe(true);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('find');
    expect(press(field, { metaKey: true })).toBe(false);
    expect(press(field, { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press(field, { ctrlKey: true, altKey: true })).toBe(false);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.matter-tabs-search .matter-search-trigger')?.getAttribute('title')).toBe('Search thread (Ctrl+K)');
    expect(host.querySelector('.matter-rail button[aria-label="Terminal"]')?.getAttribute('title')).toBe('Terminal (Ctrl+`)');
  });

  it('opens the palette with Mod+K where the page has one, but not from a terminal, an editor or under a window', () => {
    setHostPlatform('win32');
    render(null, <><textarea /><div className="xterm"><textarea className="term" /></div><div className="monaco-editor"><textarea className="code" /></div></>);
    // No search field on this page: the browser keeps its key.
    expect(press(host.querySelector('textarea')!, { key: 'k', ctrlKey: true })).toBe(false);
    options = { ...options, search: <span /> };
    render(null, <><textarea /><div className="xterm"><textarea className="term" /></div><div className="monaco-editor"><textarea className="code" /></div></>);
    expect(press(host.querySelector('.term')!, { key: 'k', ctrlKey: true })).toBe(false);
    expect(press(host.querySelector('.code')!, { key: 'k', ctrlKey: true })).toBe(false);
    expect(onSearch).not.toHaveBeenCalled();
    host.setAttribute('aria-hidden', 'true');
    expect(press(host.querySelector('textarea')!, { key: 'k', ctrlKey: true })).toBe(false);
    host.removeAttribute('aria-hidden');
    expect(press(host.querySelector('textarea')!, { key: 'k', ctrlKey: true })).toBe(true);
    expect(onSearch).toHaveBeenCalledExactlyOnceWith('palette');
  });

  it('opens the search with ⌘F on a Mac and leaves Ctrl+F to the text field', () => {
    setHostPlatform('darwin');
    render(null, <textarea aria-label="Prompt" />);
    expect(press(field, { ctrlKey: true })).toBe(false);
    expect(onSearch).not.toHaveBeenCalled();
    expect(press(field, { metaKey: true })).toBe(true);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(press(field, { metaKey: true, ctrlKey: true })).toBe(false);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.matter-tabs-search .matter-search-trigger')?.getAttribute('title')).toBe('Search thread (⌘K)');
    expect(host.querySelector('.matter-rail button[aria-label="Terminal"]')?.getAttribute('title')).toBe('Terminal (⌃`)');
  });

  it('leaves the key to a terminal, a code editor and the file tree', () => {
    for (const [platform, modifier] of [['win32', { ctrlKey: true }], ['darwin', { metaKey: true }]] as const) {
      setHostPlatform(platform);
      for (const markup of ['<div class="xterm"><textarea></textarea></div>', '<div class="monaco-editor"><textarea></textarea></div>', '<div role="tree" data-native-find><div tabindex="0" class="row"></div></div>']) {
        const holder = document.createElement('div');
        holder.innerHTML = markup;
        host.append(holder);
        expect(press(holder.querySelector('textarea, .row')!, modifier)).toBe(false);
        holder.remove();
      }
    }
    expect(onSearch).not.toHaveBeenCalled();
  });
});

describe('desktop tabs', () => {
  const tab = (key: string, extra: Partial<WorkbenchThread> = {}): WorkbenchThread => ({ key, title: key.toUpperCase(), subtitle: '', href: `/threads/${key}`, status: 'idle', favorite: false, ...extra });
  it('lists the open conversations and closes them like editor tabs', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const onNavigate = vi.fn(), onCloseTab = vi.fn();
    options = { ...baseOptions, currentKey: 'local:b', onNavigate, onCloseTab,
      workspaceThreads: [tab('local:z')],
      openTabs: [tab('local:a'), tab('local:b'), tab('local:b1', { rootKey: 'local:b' }), tab('local:c')] };
    render();
    const titles = [...host.querySelectorAll('.matter-thread-tabs .matter-group-tab > span:last-child')].map(node => node.textContent);
    expect(titles).toEqual(['LOCAL:A', 'LOCAL:B', 'LOCAL:C']);
    // Closing another tab only closes it; closing the open one moves to its neighbour.
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Close LOCAL:A"]')!.click());
    expect(onCloseTab).toHaveBeenLastCalledWith('local:a');
    expect(onNavigate).not.toHaveBeenCalled();
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Close LOCAL:B"]')!.click());
    expect(onNavigate).toHaveBeenCalledWith('/threads/local:c');
    expect(onCloseTab).toHaveBeenLastCalledWith('local:b');
  });

  it('keeps keyboard focus in the tabs when a focused ✕ closes a tab, also when the host closes it later', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    let later: (() => void) | null = null;
    const closeNow = (key: string) => { options = { ...options, openTabs: options.openTabs!.filter(item => item.key !== key && item.rootKey !== key) }; render(); };
    options = { ...baseOptions, currentKey: 'local:a', onNavigate: () => undefined,
      // A key that needs escaping in a selector must not matter.
      openTabs: [tab('local:a'), tab('local:"b"'), tab('local:c'), tab('local:d')],
      onCloseTab: key => { later = () => closeNow(key); } };
    render();
    const pressClose = (title: string) => act(() => {
      const button = [...host.querySelectorAll<HTMLButtonElement>('.matter-thread-tabs .matter-tab-close')].find(node => node.getAttribute('aria-label') === `Close ${title}`)!;
      button.focus();
      button.click();
    });
    const focused = () => document.activeElement?.closest('.matter-group-tab')?.querySelector('span:last-child')?.textContent;
    pressClose('LOCAL:"B"');
    expect(focused()).toBeUndefined();
    act(() => later!());
    expect(focused()).toBe('LOCAL:C');
    // The last tab hands focus to the one before it.
    pressClose('LOCAL:D');
    act(() => later!());
    expect(focused()).toBe('LOCAL:C');
  });

  it('keeps the sidebar switch, Back and Forward atop the sidebar, then in the tabs row when it folds, while pm brand navigates home', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const onNavigate = vi.fn();
    options = { ...baseOptions, onNavigate };
    render();
    const strip = () => host.querySelector('.matter-nav-strip');
    expect(strip()?.parentElement?.classList.contains('matter-sidebar')).toBe(true);
    expect(host.querySelector('nav.matter-rail button[aria-label="Go back"]')).toBeNull();
    expect(host.querySelector('[data-icon="home"]')).toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('.matter-nav-strip button[aria-expanded]')!.click());
    expect(strip()?.parentElement?.classList.contains('matter-tabs-row')).toBe(true);
    expect([...strip()!.querySelectorAll('button, a')].map(control => control.getAttribute('aria-label'))).toEqual(['Toggle shortcuts sidebar', 'Go back', 'Go forward']);
    expect(strip()!.querySelector('a')).toBeNull();
    const brand = host.querySelector<HTMLAnchorElement>('.matter-rail a.matter-brand')!;
    expect(brand.getAttribute('href')).toBe('/workspaces');
    act(() => brand.click());
    expect(onNavigate).toHaveBeenCalledWith('/workspaces');
  });

  it('offers New thread right after this workspace\'s count', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    options = { ...baseOptions, workspaceThreads: [tab('local:a')] };
    act(() => root.render(
      <AppShellNavContext.Provider value={{ phoneDock: false } as AppShellNavContextValue}>
        <MatterWorkbench options={options} title="A" homeHref="/workspaces" settings={null}
          newThread={<button aria-label="New thread" />} actions={null} threadMenu={null} connection={null}
          explorer={null} revealExplorer={0}><p>Conversation</p></MatterWorkbench>
      </AppShellNavContext.Provider>,
    ));
    const row = host.querySelector('.matter-section-heading-row')!;
    expect(row.querySelector('.matter-section-heading')?.textContent).toContain('This workspace');
    expect(row.querySelector('.matter-section-add [aria-label="New thread"]')).not.toBeNull();
  });

  describe('this workspace while its list is read', () => {
    const show = (next: Partial<MatterWorkbenchOptions>) => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
      phoneDock = false;
      options = { ...baseOptions, ...next };
      render();
    };
    const heading = () => [...drawer().querySelectorAll<HTMLElement>('.matter-section-heading-row')].find(row => row.textContent?.includes('This workspace'));
    const count = () => heading()?.querySelector('.matter-section-count');

    it('turns instead of counting the open thread as the whole list', () => {
      show({ currentKey: 'a', workspaceThreads: [thread('a')], workspaceThreadsStatus: { state: 'loading', known: false } });
      expect(count()?.textContent).toBe('');
      expect(count()?.querySelector('.thread-opening-ring')?.getAttribute('aria-label')).toBe('Loading conversations…');
      expect(drawer().querySelector('[data-testid="workspace-threads"] [data-thread-key="a"]')).not.toBeNull();
      show({ workspaceThreads: [thread('a'), thread('b')], workspaceThreadsStatus: { state: 'loading', known: true } });
      expect(count()?.textContent).toBe('2');
      expect(count()?.querySelector('.thread-opening-ring')).not.toBeNull();
      show({ workspaceThreads: [thread('a'), thread('b')], workspaceThreadsStatus: { state: 'ready', known: true } });
      expect(count()?.textContent).toBe('2');
      expect(heading()?.querySelector('.thread-opening-ring')).toBeNull();
    });

    it('ends in a reason with Retry, or in an empty list', () => {
      const onRetry = vi.fn();
      show({ workspaceThreads: [thread('a')], workspaceThreadsStatus: { state: 'failed', known: false, message: 'No answer', onRetry } });
      expect(count()?.textContent).toBe('—');
      expect(heading()?.querySelector('.thread-opening-ring')).toBeNull();
      expect(heading()?.querySelector('.error-mark, [data-error-mark], [class*="error-mark"]')).not.toBeNull();
      show({ workspaceThreads: [], workspaceThreadsStatus: { state: 'ready', known: true } });
      expect(count()?.textContent).toBe('0');
      expect(drawer().textContent).toContain('No conversations here yet');
      show({ workspaceThreads: [] });
      expect(heading()).toBeUndefined();
    });

    it('lists what is left of gone conversations apart, folded and uncounted', () => {
      const left = (id: string, rest: Partial<WorkbenchThread> = {}) => ({ ...thread(id), leftover: true, rootKey: 'gone', ...rest });
      const workspaceThreads = [thread('a'), left('x', { closedAt: '2026-11-01' }), left('y'), thread('b')];
      const ready = { state: 'ready', known: true } as const;
      const group = () => drawer().querySelector<HTMLElement>('[data-testid="other-agent-threads"]')!;
      const toggle = () => group().querySelector<HTMLButtonElement>('button.matter-section-heading')!;
      show({ workspaceThreads, workspaceThreadsStatus: ready });
      expect(count()?.textContent).toBe('2');
      expect(toggle().getAttribute('aria-label')).toBe('Other agent threads (2)');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(group().querySelector('.matter-thread-row')).toBeNull();
      act(() => toggle().click());
      expect([...group().querySelectorAll('.matter-thread-row')].map(row => row.getAttribute('data-thread-key'))).toEqual(['y', 'x']);
      expect(group().querySelector('[data-reorder-key]')).toBeNull();
      act(() => toggle().click());
      // Work and questions inside show on the folded heading; the open thread unfolds it.
      show({ workspaceThreads: [thread('a'), left('y', { status: 'running' }), left('z', { status: 'waiting' })], workspaceThreadsStatus: ready });
      expect(toggle().getAttribute('aria-label')).toBe('Other agent threads (2) · 1 waiting for you · 1 running');
      expect(toggle().querySelector('.matter-status-dot')?.getAttribute('data-status')).toBe('waiting');
    });

    it('unfolds them for the open thread', () => {
      show({ currentKey: 'y', workspaceThreads: [thread('a'), { ...thread('y'), leftover: true, rootKey: 'gone' }], workspaceThreadsStatus: { state: 'ready', known: true } });
      expect(drawer().querySelector('[data-testid="other-agent-threads"] [data-thread-key="y"]')?.getAttribute('aria-current')).toBe('page');
    });
  });

  it('opens the thread\'s own menu on a right-click on a tab or a row, instead of the browser\'s', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const contexts: { key: string; x: number; y: number; close: () => void }[] = [];
    options = { ...baseOptions, currentKey: 'local:a', workspaceThreads: [tab('local:a'), tab('local:b')],
      renderThreadMenu: (thread, context) => {
        if (!context) return null;
        contexts.push({ key: thread.key, x: context.x, y: context.y, close: context.onClose });
        return <div data-testid="thread-menu">{thread.title}</div>;
      } };
    render();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 30 });
    act(() => { host.querySelectorAll('.matter-thread-tabs .matter-group-tab')[1]!.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(host.querySelector('[data-testid="thread-menu"]')?.textContent).toBe('LOCAL:B');
    expect(contexts.at(-1)).toMatchObject({ key: 'local:b', x: 120, y: 30 });
    act(() => contexts.at(-1)!.close());
    expect(host.querySelector('[data-testid="thread-menu"]')).toBeNull();
    const row = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 200 });
    act(() => { host.querySelector('[data-testid="workspace-threads"] .matter-thread-row')!.dispatchEvent(row); });
    expect(row.defaultPrevented).toBe(true);
    expect(contexts.at(-1)).toMatchObject({ key: 'local:a', x: 40, y: 200 });
  });

  it('gives an agent thread\'s menu from the tab\'s list no tab actions, so it cannot close its parent or the other tabs', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const contexts: { key: string; context: ThreadMenuContext }[] = [];
    const onNavigate = vi.fn(), onCloseTab = vi.fn();
    const parent = tab('local:a'), other = tab('local:b');
    const child = { ...tab('local:child'), rootKey: 'local:a', parentKey: 'local:a' };
    options = { ...baseOptions, currentKey: 'local:a', workspaceThreads: [parent, child, other], openTabs: [parent, child, other], onNavigate, onCloseTab,
      renderThreadMenu: (thread, context) => {
        if (!context) return null;
        contexts.push({ key: thread.key, context });
        return <div data-testid="thread-menu">{thread.title}</div>;
      } };
    render();
    const contextmenu = (node: Element) => act(() => { node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 60 })); });
    const badge = host.querySelector<HTMLButtonElement>('.matter-thread-tabs .matter-group-toggle')!;
    act(() => badge.click());
    contextmenu(document.querySelector(`#matter-agent-threads a[href="${child.href}"]`)!);
    expect(contexts.at(-1)!.key).toBe('local:child');
    expect(contexts.at(-1)!.context.tab).toBeUndefined();
    expect(contexts.at(-1)!.context.returnFocus).toBe(badge);
    expect(document.querySelector('#matter-agent-threads')).toBeNull();
    expect(host.querySelectorAll('[data-testid="thread-menu"]')).toHaveLength(1);
    expect(onNavigate).not.toHaveBeenCalled(); expect(onCloseTab).not.toHaveBeenCalled();
    // The parent's own tab keeps them, and they act on the parent.
    contextmenu(host.querySelector('.matter-thread-tabs .matter-group-tab')!);
    expect(contexts.at(-1)!.key).toBe('local:a');
    act(() => contexts.at(-1)!.context.tab!.closeOthers!());
    expect(onCloseTab.mock.calls).toEqual([['local:b']]);
  });
});


it('renders optional host slots before the existing sidebar and rail controls', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  options = { ...baseOptions, sidebarLeading: <section data-testid="host-activity">Activity</section>, railLeading: <button aria-label="Host map" />, railBottomLeading: <button aria-label="Host update" /> };
  render();
  expect(drawer().querySelector('.matter-sidebar-scroll')?.firstElementChild?.getAttribute('data-testid')).toBe('host-activity');
  const rail = host.querySelector('.matter-rail')!;
  expect(rail.querySelector('.matter-brand')?.nextElementSibling?.getAttribute('aria-label')).toBe('Host map');
  expect(rail.querySelector('button[aria-label="Chat"]')).not.toBeNull();
  expect([...rail.querySelectorAll('.matter-rail-bottom > button')].map(button => button.getAttribute('aria-label'))).toEqual(['Device monitor', 'Host update', 'Open settings']);
  expect(drawer().querySelector('[data-testid="shortcuts"]')).not.toBeNull();
});

it('disables workspace tools and closes an existing explorer when the host leaves workspace context', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  render();
  const explorer = () => host.querySelector<HTMLButtonElement>('.matter-rail button[aria-label="Toggle Explorer"]')!;
  act(() => explorer().click()); expect(host.querySelector('.matter-explorer')).not.toBeNull();
  options = { ...baseOptions, workspaceControlsEnabled: false }; render();
  expect(explorer().disabled).toBe(true); expect(host.querySelector('.matter-explorer')).toBeNull();
  expect(host.querySelector<HTMLButtonElement>('.matter-toolbar-toggle')?.disabled).toBe(true);
  options = baseOptions; render(); expect(explorer().disabled).toBe(false);
});


describe('persistent routed navigation', () => {
  it('retains sidebar DOM, scroll, width and folding while replacing a route workbench', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const page = (key: string) => <PersistentWorkbenchNavigation><MatterWorkbench key={key}
      options={{ ...baseOptions, sidebarLeading: <p>{key} activity</p> }} title={key} homeHref="/workspaces"
      settings={<button>Account</button>} newThread={null} actions={null} threadMenu={null} connection={null} explorer={null} revealExplorer={0}>
      <p>{key} content</p>
    </MatterWorkbench></PersistentWorkbenchNavigation>;
    act(() => root.render(page('devices')));
    const sidebar = host.querySelector<HTMLElement>('.matter-sidebar')!;
    const scroll = sidebar.querySelector<HTMLElement>('.matter-sidebar-scroll')!;
    scroll.scrollTop = 70;
    const resize = host.querySelector<HTMLElement>('.matter-sidebar-resize')!;
    act(() => resize.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' })));
    const frame = host.querySelector<HTMLElement>('.is-navigation-frame')!;
    const width = frame.style.getPropertyValue('--matter-sidebar-width');
    act(() => root.render(page('thread')));
    expect(frame.style.getPropertyValue('--matter-frame-nav-width')).toBe('110px');
    expect(host.querySelector('.matter-sidebar')).toBe(sidebar);
    expect(scroll.scrollTop).toBe(70);
    expect(frame.style.getPropertyValue('--matter-sidebar-width')).toBe(width);
    expect(sidebar.textContent).toContain('thread activity');
    expect(host.querySelectorAll('.matter-rail')).toHaveLength(1);
    const fold = sidebar.querySelector<HTMLButtonElement>('.matter-nav-strip button')!;
    act(() => fold.click());
    act(() => root.render(page('workspaces')));
    expect(frame.classList.contains('is-sidebar-hidden')).toBe(true);
    expect(frame.style.getPropertyValue('--matter-frame-nav-width')).toBe('110px');
    expect(host.querySelector('.matter-sidebar')).toBe(sidebar);
    expect(host.textContent).toContain('workspaces content');
  });
  it('delegates the retained Explorer control to the active routed workbench', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    act(() => root.render(<PersistentWorkbenchNavigation><MatterWorkbench options={baseOptions} title="Thread" homeHref="/workspaces"
      settings={null} newThread={null} actions={null} threadMenu={null} connection={null} explorer={<p>File tree</p>} revealExplorer={0}>Conversation</MatterWorkbench></PersistentWorkbenchNavigation>));
    const explorer = host.querySelector<HTMLButtonElement>('.matter-rail button:has([data-icon="explorer"])')!;
    act(() => explorer.click());
    expect(host.querySelector('.is-navigation-hosted .matter-explorer')?.textContent).toContain('File tree');
    expect(explorer.getAttribute('aria-pressed')).toBe('true');
  });
});

it('uses shortLabel and tooltip on unified tool panels and surfaces attention on phone More button', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  phoneDock = true;
  options = {
    ...baseOptions,
    toolPanels: [{
      id: 'thread-dock',
      label: 'Thread panel · Schedules · run failed',
      shortLabel: 'Thread panel',
      tooltip: 'Thread panel (Git · Environments · Schedules) · Schedules · run failed',
      icon: <span data-icon="thread-dock" />,
      active: false,
      attention: 'failed',
      onToggle: () => {},
    }],
  };
  render();
  const more = host.querySelector<HTMLButtonElement>('button.matter-phone-more')!;
  expect(more.getAttribute('data-attention')).toBe('failed');
  expect(more.getAttribute('aria-label')).toContain('Thread panel · Schedules · run failed');
  expect(more.querySelector('.tool-attention-mark .matter-status-dot')?.getAttribute('data-status')).toBe('failed');
  act(() => more.click());
  const tile = host.querySelector<HTMLButtonElement>('.matter-phone-sheet-tools button[aria-label="Thread panel · Schedules · run failed"]')!;
  expect(tile.textContent).toBe('Thread panel');
  expect(tile.getAttribute('title')).toBe('Thread panel (Git · Environments · Schedules) · Schedules · run failed');
});

describe('inboxSlot', () => {
  it('renders inboxSlot next to the notification bell on desktop', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    options = { ...baseOptions, inboxSlot: <button data-testid="inbox-chip">3</button> };
    render();
    const desktopEnd = host.querySelector('.matter-tabs-end')!;
    const desktopSlot = desktopEnd.querySelector('.matter-inbox-slot');
    expect(desktopSlot?.querySelector('[data-testid="inbox-chip"]')?.textContent).toBe('3');
    expect(desktopSlot?.nextElementSibling?.getAttribute('aria-label')).toContain('Notifications');
  });

  it('renders inboxSlot next to the notification bell in phone dock topbar', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    phoneDock = true;
    options = { ...baseOptions, inboxSlot: <button data-testid="inbox-chip">3</button> };
    render();
    const dockBar = topbar();
    const dockSlot = dockBar.querySelector('.matter-inbox-slot');
    expect(dockSlot?.querySelector('[data-testid="inbox-chip"]')?.textContent).toBe('3');
    expect(dockSlot?.nextElementSibling?.getAttribute('aria-label')).toContain('Notifications');
  });

  it('renders inboxSlot next to the notification bell in classic phone topbar', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    phoneDock = false;
    options = { ...baseOptions, inboxSlot: <button data-testid="inbox-chip">3</button> };
    render();
    const classicEnd = topbar().querySelector('.matter-topbar-end')!;
    const classicSlot = classicEnd.querySelector('.matter-inbox-slot');
    expect(classicSlot?.querySelector('[data-testid="inbox-chip"]')?.textContent).toBe('3');
    expect(classicSlot?.nextElementSibling?.getAttribute('aria-label')).toContain('Notifications');
  });
});

describe('the current row in a long list', () => {
  // Rows 60px high in a 400px list: each list scrolls on its own.
  const ROW = 60, LIST = 400;
  const many = Array.from({ length: 20 }, (_, i) => thread(`t${i}`));
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const list = this.closest<HTMLElement>('.matter-sidebar-scroll, .matter-phone-sheet-body');
      if (this === list) return DOMRect.fromRect({ x: 0, y: 100, width: 300, height: LIST });
      if (list && this.classList.contains('matter-thread-entry')) {
        const index = [...list.querySelectorAll('.matter-thread-entry')].indexOf(this);
        return DOMRect.fromRect({ x: 0, y: 100 + index * ROW - list.scrollTop, width: 300, height: ROW });
      }
      return DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('opens the phone drawer with the current conversation in sight', () => {
    phoneDock = false;
    localStorage.clear();
    options = { ...baseOptions, currentKey: 't18', onCloseTab: vi.fn(), openTabs: many, workspaceThreads: many, threads: [] };
    render();
    const list = drawer().querySelector<HTMLElement>('.matter-sidebar-scroll')!;
    expect(list.scrollTop).toBe(0);
    act(() => topbar().querySelector<HTMLButtonElement>('button[aria-expanded]')!.click());
    const row = drawer().querySelector<HTMLElement>('[data-testid="workspace-threads"] [aria-current="page"]')!.closest<HTMLElement>('.matter-thread-entry')!;
    const top = row.getBoundingClientRect().top;
    expect(top).toBeGreaterThanOrEqual(100);
    expect(top + ROW).toBeLessThanOrEqual(100 + LIST);
    // In the middle, with its neighbours around it.
    expect(top).toBe(100 + (LIST - ROW) / 2);
  });

  it('opens the thread sheet with the current thread in sight, and leaves a shown row where it is', () => {
    options = { ...baseOptions, currentKey: 't18', onReorderWorkspaceThreads: vi.fn(), workspaceThreads: many, threads: many };
    render();
    act(() => host.querySelector<HTMLButtonElement>('.matter-phone-thread')!.click());
    const body = host.querySelector<HTMLElement>('section.matter-phone-sheet[aria-label="Threads"] .matter-phone-sheet-body')!;
    const current = () => body.querySelector<HTMLElement>('[data-testid="sheet-workspace-threads"] [aria-current="page"]')!.closest<HTMLElement>('.matter-thread-entry')!;
    const top = current().getBoundingClientRect().top;
    expect(top).toBeGreaterThanOrEqual(100);
    expect(top + ROW).toBeLessThanOrEqual(100 + LIST);
    // Opened again with the row on screen: the list does not move.
    act(() => body.closest('section')!.querySelector<HTMLButtonElement>('.matter-phone-sheet-close')!.click());
    expect(body.closest('section')!.hasAttribute('data-open')).toBe(false);
    const scrolled = body.scrollTop;
    act(() => host.querySelector<HTMLButtonElement>('.matter-phone-thread')!.click());
    expect(body.scrollTop).toBe(scrolled);
  });
});

describe('palette', () => {
  let palette: WorkbenchPalette | null = null;
  function Probe() { palette = useWorkbenchPalette(); return null; }
  const thread = (key: string, extra: Partial<WorkbenchThread> = {}): WorkbenchThread => ({ key, title: key, subtitle: 'shop', href: `/threads/${key}`, status: 'idle', favorite: false, ...extra });
  const ids = () => palette!.commands.map(command => command.id);
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    palette = null;
    options = { ...baseOptions, search: <Probe />, searchOpen: true };
  });

  it('is built only while the field is open', () => {
    options = { ...options, searchOpen: false };
    render();
    expect(palette).toBeNull();
  });
  it('lists recent conversations first and fills up with the newest of this workspace', () => {
    options = { ...options, currentKey: 'a',
      threads: [thread('a'), thread('b'), thread('b-child', { rootKey: 'b' }), thread('gone', { closedAt: '2026-01-01' })],
      workspaceThreads: [thread('a'), thread('old'), thread('b'), thread('new')] };
    render();
    expect(palette!.recents.map(item => item.key)).toEqual(['b', 'new', 'old']);
    // The open thread is nowhere to go; everything else can be searched.
    expect(palette!.threads.map(item => item.key).sort()).toEqual(['b', 'b-child', 'gone', 'new', 'old']);
  });
  it('offers exactly what this page and this reader have', () => {
    const setThemeMode = vi.fn(), openThreadMap = vi.fn(), git = vi.fn();
    nav = { effectiveTheme: 'dark', setThemeMode, openThreadMap, threadMapShortcut: 'Mod+0' };
    options = { ...options, onNewThread: vi.fn(), onOpenSettings: vi.fn(), toolPanels: [
      { id: 'thread-dock', label: 'Thread sidebar', icon: null, active: false, onToggle: vi.fn(), commands: [{ id: 'git', label: 'Git', run: git }] },
      { id: 'panel', label: 'Plugin', icon: null, active: false, onToggle: vi.fn() },
    ] };
    render();
    expect(ids()).toEqual(['new-thread', 'find-in-thread', 'terminal', 'files', 'git', 'panel', 'thread-map', 'theme-light', 'settings']);
    expect(palette!.commands.find(command => command.id === 'terminal')?.shortcut).toBe('Ctrl+`');
    expect(palette!.commands.find(command => command.id === 'thread-map')?.shortcut).toBe('Mod+0');
    act(() => palette!.commands.find(command => command.id === 'theme-light')!.run());
    expect(setThemeMode).toHaveBeenCalledWith('light');
    // A shared-thread viewer: no terminal, no new thread, no settings of a scoped page.
    nav = { effectiveTheme: 'light', setThemeMode };
    options = { ...baseOptions, search: <Probe />, searchOpen: true, terminalEnabled: false };
    render();
    expect(ids()).toEqual(['find-in-thread', 'files', 'theme-dark']);
    // A page without a thread has nothing to find in and no files.
    options = { ...options, emptyWorkspace: true };
    render();
    expect(ids()).toEqual(['theme-dark']);
  });
  it('matches every typed word in any order, and an action by its English name in any language', () => {
    const threads = [thread('1', { title: 'Orders table', subtitle: 'api' }), thread('2', { title: 'Fix the discount', subtitle: 'orders' })];
    expect(matchingThreads(threads, 'orders').map(item => item.key)).toEqual(['1', '2']);
    expect(matchingThreads(threads, 'discount fix').map(item => item.key)).toEqual(['2']);
    expect(matchingCommands([{ id: 'new-thread', label: '新建线程', run() {} }], 'new').length).toBe(1);
  });
});
