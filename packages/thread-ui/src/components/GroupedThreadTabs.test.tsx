/** @vitest-environment jsdom */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GroupedThreadTabs, agentThreadCounts, groupThreads, threadGroupActivity } from './GroupedThreadTabs';
import { closeSecondaries } from './menu/useExclusiveSecondary';
import { AgentChip, useAgentArt } from './AgentChip';
import { useRef } from 'react';
import type { WorkbenchThread } from './MatterWorkbench';
const thread = (key: string, rootKey?: string): WorkbenchThread => ({key, rootKey, title: key, href: `/threads/${key}`, status: 'running', subtitle: '', favorite: false});

describe('agent thread groups', () => {
  it('distinguishes idle parents with running descendants and preserves their own execution and error states', () => {
    const children = [thread('child', 'root'), { ...thread('grandchild', 'root'), parentKey: 'child' }];
    for (const status of ['idle', 'unread']) {
      const parent = { ...thread('root'), status };
      expect(threadGroupActivity(parent, children)).toMatchObject({ status: 'agents-running', label: expect.stringContaining('2 agent threads running') });
      expect(parent.status).toBe(status);
      expect(threadGroupActivity(parent, children.map(child => ({ ...child, status: 'idle' })))).toMatchObject({ status });
    }
    for (const status of ['running', 'failed', 'interrupted', 'unknown']) {
      expect(threadGroupActivity({ ...thread('root'), status }, children).status).toBe(status);
    }
  });
  it('updates a group indicator when its last running child finishes without changing the parent link', () => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container);
    const parent = { ...thread('root'), status: 'idle' };
    try {
      flushSync(() => root.render(<GroupedThreadTabs threads={[parent, thread('child', 'root')]} currentKey="root" onNavigate={vi.fn()} />));
      expect(container.querySelector('[role="img"]')?.getAttribute('data-status')).toBe('agents-running');
      expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Idle, read · 1 agent thread running');
      expect(container.querySelector('a')?.getAttribute('href')).toBe('/threads/root');
      expect(container.querySelector('.matter-group-toggle')?.hasAttribute('data-running')).toBe(true);
      flushSync(() => root.render(<GroupedThreadTabs threads={[parent, { ...thread('child', 'root'), status: 'idle' }]} currentKey="root" onNavigate={vi.fn()} />));
      expect(container.querySelector('[role="img"]')?.getAttribute('data-status')).toBe('idle');
      expect(container.querySelector('.matter-group-toggle')?.hasAttribute('data-running')).toBe(false);
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
  it('marks a draft only on tabs that are not open, and keeps the title in its truncating span', () => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container);
    try {
      flushSync(() => root.render(<GroupedThreadTabs threads={[{ ...thread('open'), draft: 'typing' }, { ...thread('other'), draft: 'later' }]} currentKey="open" onNavigate={vi.fn()} />));
      const [open, other] = Array.from(container.querySelectorAll('a'));
      expect(open.querySelector('.matter-tab-draft')).toBeNull();
      expect(open.querySelector('.matter-tab-title')?.textContent).toBe('open');
      expect(other.querySelector('.matter-tab-draft')?.getAttribute('aria-label')).toBe('Has an unsent draft');
      expect(other.querySelector('.matter-tab-title')?.textContent).toBe('other');
      expect(other.getAttribute('title')).toContain('Has an unsent draft');
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
  it('lists files opened as tabs after their conversation, marks the one read and closes with × or a middle click', () => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container);
    const file = (path: string, dirty = false) => ({ key: `/threads/a?file=${path}`, href: `/threads/a?file=${path}`, path, name: path.split('/').at(-1)!, dirty });
    const onNavigate = vi.fn(), onCloseFile = vi.fn();
    const threads = [{ ...thread('a'), files: [file('src/cart.js'), file('README.md', true)] }, thread('b')];
    const show = (currentFile: string | null) => flushSync(() => root.render(
      <GroupedThreadTabs threads={threads} currentKey="a" onNavigate={onNavigate} currentFile={currentFile} onCloseFile={onCloseFile} />));
    try {
      show('/threads/a?file=README.md');
      expect([...container.querySelectorAll('.matter-tab-title')].map(tab => tab.textContent)).toEqual(['a', 'cart.js', 'README.md', 'b']);
      expect([...container.querySelectorAll('[aria-current="page"]')].map(tab => tab.getAttribute('title'))).toEqual(['README.md']);
      // One group moves when dragged: the conversation with its files.
      expect([...container.querySelectorAll<HTMLElement>('[data-reorder-key]')].map(item => item.dataset.reorderKey)).toEqual(['a', 'b']);
      const [cart, readme] = container.querySelectorAll<HTMLElement>('.matter-file-tab');
      flushSync(() => cart!.querySelector('a')!.click());
      expect(onNavigate).toHaveBeenCalledWith('/threads/a?file=src/cart.js');
      flushSync(() => cart!.querySelector('a')!.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true })));
      flushSync(() => readme!.querySelector<HTMLButtonElement>('button[aria-label="Close README.md (unsaved edits)"]')!.click());
      expect(onCloseFile.mock.calls.map(call => call[0].path)).toEqual(['src/cart.js', 'README.md']);
      show(null);
      expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('a');
      // A list without file tabs (a phone's strip) leaves them out.
      flushSync(() => root.render(<GroupedThreadTabs threads={threads} currentKey="a" onNavigate={onNavigate} />));
      expect(container.querySelector('.matter-file-tab')).toBeNull();
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
  it('groups children and grandchildren by the device-scoped root while preserving unrelated and missing-root threads', () => {
    const groups = groupThreads([thread('mac:child', 'mac:root'), thread('mac:root'), thread('mac:grandchild', 'mac:root'), thread('wsl:root'), thread('wsl:orphan', 'wsl:missing')]);
    expect(groups.map(g => g.root.key)).toEqual(['mac:root', 'wsl:root', 'wsl:orphan']);
    expect(groups[0].children.map(t => t.key)).toEqual(['mac:child', 'mac:grandchild']);
  });
  it('deduplicates a thread that arrives from both the live list and its fetched family', () => {
    const duplicate = thread('mac:child', 'mac:root');
    const groups = groupThreads([
      thread('mac:root'),
      duplicate,
      { ...duplicate, title: 'updated child title' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].children).toHaveLength(1);
    expect(groups[0].children[0]).toMatchObject({ key: 'mac:child', title: 'updated child title' });
  });
  it('keeps fan-out collapsed, identifies the selected child and opens navigable child links outside the scrolling tabs', () => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container); const navigate = vi.fn();
    try {
      flushSync(() => root.render(<GroupedThreadTabs threads={[thread('root'), thread('child', 'root'), thread('grandchild', 'root')]} currentKey="child" onNavigate={navigate} />));
      expect(container.querySelectorAll('a')).toHaveLength(1);
      expect(container.querySelector('[aria-current="page"]')?.textContent).toContain('root · child');
      const button = container.querySelector('button')!;
      expect(button.getAttribute('aria-expanded')).toBe('false');
      flushSync(() => button.click());
      const menu = document.querySelector('#matter-agent-threads')!;
      expect(container.contains(menu)).toBe(false);
      expect(menu.querySelectorAll('a')).toHaveLength(3);
      const child = menu.querySelector<HTMLAnchorElement>('a[href="/threads/grandchild"]')!;
      flushSync(() => child.click());
      expect(navigate).toHaveBeenCalledWith('/threads/grandchild');
      expect(document.querySelector('#matter-agent-threads')).toBeNull();
      flushSync(() => button.click());
      flushSync(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
      expect(document.querySelector('#matter-agent-threads')).toBeNull();
      expect(document.activeElement).toBe(button);
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
  it.each(['pointer', 'keyboard'])('opens the menu of the agent thread itself from its row by %s, without opening it, and replaces the list', how => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container), navigate = vi.fn(), onThreadMenu = vi.fn(), onClose = vi.fn();
    const closed = { ...thread('closed', 'root'), closedAt: '2026-11-01T00:00:00Z' };
    try {
      flushSync(() => root.render(<GroupedThreadTabs threads={[thread('root'), thread('child', 'root'), thread('other', 'root'), closed]} currentKey="child"
        onNavigate={navigate} onThreadMenu={onThreadMenu} onClose={onClose} />));
      const badge = container.querySelector<HTMLButtonElement>('.matter-group-toggle')!;
      for (const key of ['other', 'closed', 'child', 'root']) {
        flushSync(() => badge.click());
        const row = document.querySelector<HTMLAnchorElement>(`#matter-agent-threads a[href="/threads/${key}"]`)!;
        const event = how === 'pointer'
          ? new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 50, clientY: 60 })
          : new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'F10', shiftKey: true });
        flushSync(() => { row.dispatchEvent(event); });
        expect(event.defaultPrevented).toBe(true);
        const [target, x, y, returnFocus, fromTab] = onThreadMenu.mock.lastCall!;
        expect(target.key).toBe(key);
        expect([x, y]).toEqual(how === 'pointer' ? [50, 60] : [0, 4]);
        expect(returnFocus).toBe(badge);
        expect(fromTab).toBe(false);
        expect(document.querySelector('#matter-agent-threads')).toBeNull();
      }
      expect(onThreadMenu).toHaveBeenCalledTimes(4);
      expect(navigate).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      // The tab itself is still a tab.
      flushSync(() => { container.querySelector('.matter-group-tab')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
      expect(onThreadMenu.mock.lastCall![0].key).toBe('root');
      expect(onThreadMenu.mock.lastCall![4]).toBe(true);
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
  it('leaves the browser\'s menu on a row when the host has none, and closes when another menu opens', () => {
    const container = document.createElement('nav'); document.body.append(container);
    const root = createRoot(container);
    try {
      flushSync(() => root.render(<GroupedThreadTabs threads={[thread('root'), thread('child', 'root')]} currentKey="root" onNavigate={vi.fn()} />));
      flushSync(() => container.querySelector<HTMLButtonElement>('.matter-group-toggle')!.click());
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      flushSync(() => { document.querySelector('#matter-agent-threads a')!.dispatchEvent(event); });
      expect(event.defaultPrevented).toBe(false);
      expect(document.querySelector('#matter-agent-threads')).not.toBeNull();
      flushSync(() => closeSecondaries());
      expect(document.querySelector('#matter-agent-threads')).toBeNull();
    } finally { flushSync(() => root.unmount()); container.remove(); }
  });
});

it('counts every agent thread, closed ones too, names how many run and lists closed ones last', () => {
  const container = document.createElement('nav'); document.body.append(container);
  const root = createRoot(container), parent = { ...thread('root'), status: 'idle' };
  // A closed agent thread never counts as running, whatever status it kept.
  const closed = { ...thread('closed', 'root'), closedAt: '2026-11-01T00:00:00Z' };
  const idle = { ...thread('open', 'root'), status: 'idle' };
  const running = { ...thread('busy', 'root'), status: 'running' };
  try {
    flushSync(() => root.render(<GroupedThreadTabs threads={[parent, closed, idle]} currentKey="root" onNavigate={vi.fn()} />));
    const button = container.querySelector<HTMLButtonElement>('.matter-group-toggle')!;
    expect(button.textContent).toBe('2'); expect(button.getAttribute('aria-label')).toBe('root: 2 agent threads');
    expect(button.title).toBe('root: 2 agent threads'); expect(button.hasAttribute('data-running')).toBe(false);
    flushSync(() => button.click());
    const links = [...document.querySelectorAll<HTMLAnchorElement>('#matter-agent-threads a')];
    expect(links.map(link => link.textContent)).toEqual(['root', 'open', 'closed']);
    expect(links[2].style.color).toBe('var(--theme-fg-muted)');
    // Every agent thread closed: the count stays.
    flushSync(() => root.render(<GroupedThreadTabs threads={[parent, closed]} currentKey="root" onNavigate={vi.fn()} />));
    expect(button.textContent).toBe('1'); expect(button.classList.contains('is-badge')).toBe(true);
    expect(container.querySelector('[role="img"]')?.getAttribute('data-status')).toBe('idle');
    expect(document.querySelector('#matter-agent-threads a[href="/threads/closed"]')).not.toBeNull();
    // A running one lights the robot and is named.
    flushSync(() => root.render(<GroupedThreadTabs threads={[parent, closed, running]} currentKey="root" onNavigate={vi.fn()} />));
    expect(button.textContent).toBe('2'); expect(button.getAttribute('aria-label')).toBe('root: 2 agent threads, 1 running');
    expect(button.hasAttribute('data-running')).toBe(true);
  } finally { flushSync(() => root.unmount()); container.remove(); }
});

it('agentThreadCounts counts closed agent threads and only open running ones', () => {
  expect(agentThreadCounts([{ status: 'idle', closedAt: '2026-11-01' }, { status: 'running' }, { status: 'idle' }])).toEqual({ total: 3, running: 1 });
  expect(agentThreadCounts([])).toEqual({ total: 0, running: 0 });
});

describe('Classic harness avatars', () => {
  it('renders decorative harness avatar tiles in Classic tabs and grouped children menus', () => {
    const css = readFileSync(path.resolve(__dirname, '../styles/matter-workbench.css'), 'utf8');
    expect(css).toMatch(/\.matter-thread-avatar\s*\{[^}]*display:\s*inline-block;[^}]*flex:\s*none;[^}]*width:\s*16px;[^}]*height:\s*16px;/s);

    const container = document.createElement('nav');
    document.body.append(container);
    const root = createRoot(container);
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList.contains('matter-thread-avatar')) {
        return { x: 10, y: 9, left: 10, top: 9, right: 26, bottom: 25, width: 16, height: 16, toJSON: () => ({}) } as DOMRect;
      }
      return { x: 0, y: 0, left: 0, top: 0, right: 160, bottom: 34, width: 160, height: 34, toJSON: () => ({}) } as DOMRect;
    };
    try {
      const parent: WorkbenchThread = { ...thread('root'), agent: 'antigravity', status: 'running' };
      const child: WorkbenchThread = { ...thread('child', 'root'), agent: 'qwen', status: 'idle' };
      flushSync(() => root.render(<GroupedThreadTabs threads={[parent, child]} currentKey="root" onNavigate={vi.fn()} />));

      const group = container.querySelector('.matter-thread-group')!;
      const avatar = group.querySelector('.matter-group-tab > .matter-thread-avatar')!;
      expect(avatar).not.toBeNull();
      expect(avatar.getAttribute('data-agent')).toBe('antigravity');
      expect(avatar.getAttribute('aria-hidden')).toBe('true');
      expect(group.hasAttribute('data-avatar')).toBe(true);

      const toggle = group.querySelector<HTMLButtonElement>('.matter-group-toggle')!;
      flushSync(() => toggle.click());
      const childAvatars = [...document.querySelectorAll('#matter-agent-threads .matter-thread-avatar')];
      expect(childAvatars.map(node => [node.getAttribute('data-agent'), node.getAttribute('aria-hidden')])).toEqual([
        ['antigravity', 'true'],
        ['qwen', 'true'],
      ]);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      flushSync(() => root.unmount());
      container.remove();
    }
  });

  it('activates AgentChip art from built-in agent-art.css and falls back to monogram when disabled', async () => {
    const artStyle = document.createElement('style');
    artStyle.textContent = readFileSync(path.resolve(__dirname, '../styles/agent-art.css'), 'utf8');
    document.head.append(artStyle);
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const disable = document.createElement('style');
    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      useAgentArt(ref, []);
      return <div ref={ref}><AgentChip agent="antigravity" /><AgentChip agent="unknown-agent" /></div>;
    }
    try {
      flushSync(() => root.render(<Harness />));
      const chips = [...host.querySelectorAll<HTMLElement>('.thread-map-agent')];
      expect(chips.map(chip => chip.hasAttribute('data-art'))).toEqual([true, true]);
      expect(getComputedStyle(chips[0]!).getPropertyValue('--theme-agent-avatar')).toContain('data:image/svg+xml');
      expect(getComputedStyle(chips[1]!).getPropertyValue('--theme-agent-avatar')).toContain('data:image/svg+xml');
      expect(getComputedStyle(chips[0]!).getPropertyValue('--theme-agent-avatar')).not.toBe(
        getComputedStyle(chips[1]!).getPropertyValue('--theme-agent-avatar'),
      );

      disable.textContent = ':root[data-theme-preset="no-art"] [data-agent] { --theme-agent-avatar: none; }';
      document.head.append(disable);
      document.documentElement.dataset.themePreset = 'no-art';
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(chips.map(chip => chip.hasAttribute('data-art'))).toEqual([false, false]);
      expect(chips.map(chip => chip.textContent)).toEqual(['AG', 'Un']);
    } finally {
      delete document.documentElement.dataset.themePreset;
      disable.remove();
      artStyle.remove();
      flushSync(() => root.unmount());
      host.remove();
    }
  });
});

it('groups a long list in one pass, keeping its order and closed agents last', () => {
  let reads = 0;
  const counted = (thread: WorkbenchThread) => new Proxy(thread, { get: (target, name) => { reads += 1; return Reflect.get(target, name); } });
  const row = (key: string, rest: Partial<WorkbenchThread> = {}): WorkbenchThread => ({ key, title: key, subtitle: '', href: '', status: 'idle', favorite: false, ...rest });
  const list = (roots: number) => Array.from({ length: roots }, (_, root) => [
    row(`r${root}`), row(`r${root}-closed`, { rootKey: `r${root}`, closedAt: '2026-11-01' }), row(`r${root}-open`, { rootKey: `r${root}` }),
  ]).flat().map(counted);
  const work = (roots: number) => { const threads = list(roots); reads = 0; const groups = groupThreads(threads); return { groups, reads }; };
  const small = work(100), large = work(1000);
  expect(large.groups.map(group => group.root.key)).toEqual(Array.from({ length: 1000 }, (_, root) => `r${root}`));
  expect(large.groups[7]!.children.map(child => child.key)).toEqual(['r7-open', 'r7-closed']);
  expect(large.reads).toBe(small.reads * 10);
});
