// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceFileTabs, type WorkspaceFileTab } from './graph-workspace/WorkspaceFileTabs';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The file tab strip, closed with the keyboard: focus sits on a tab's ✕ when it
// is pressed, as Enter on a focused ✕ does in a browser.
let host: HTMLDivElement, root: Root;
let tabs: WorkspaceFileTab[], dirty: Set<string>;
let onClose: (path: string) => void, onSaveAndClose: ((path: string) => Promise<void>) | undefined;
const file = (name: string): WorkspaceFileTab => ({ name, path: `src/${name}`, pinned: true });
const render = () => act(() => root.render(
  <WorkspaceFileTabs activePath={tabs[0]?.path ?? null} dirtyPaths={dirty} onClose={path => onClose(path)} onSelect={() => undefined}
    tabs={tabs} {...(onSaveAndClose ? { onSaveAndClose } : {})} />,
));
const removeTab = (path: string) => { tabs = tabs.filter(tab => tab.path !== path); render(); };
const pressClose = (name: string) => act(() => {
  const button = host.querySelector<HTMLButtonElement>(`[aria-label="Close ${name}"]`)!;
  button.focus();
  button.click();
});
const focusedTab = () => document.activeElement?.getAttribute('role') === 'tab' ? document.activeElement.getAttribute('title') : null;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(node => node.textContent === label)!;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  tabs = ['a.ts', 'b.ts', 'c.ts', 'd.ts'].map(file);
  dirty = new Set();
  onClose = removeTab;
  onSaveAndClose = undefined;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('closing a file tab with the keyboard', () => {
  it('moves focus to the tab that takes its place', () => {
    render();
    pressClose('b.ts');
    expect(focusedTab()).toBe('src/c.ts');
  });

  it('moves focus to the one before when the last tab closes', () => {
    render();
    pressClose('d.ts');
    expect(focusedTab()).toBe('src/c.ts');
  });

  it('leaves focus on the page when the only tab closes, without failing', () => {
    tabs = [file('a.ts')];
    render();
    pressClose('a.ts');
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('lands once a close that waits for its host finishes', async () => {
    let finish = () => undefined as void;
    onClose = path => { finish = () => removeTab(path); };
    render();
    pressClose('b.ts');
    // Nothing moved while the tab is still there.
    expect(focusedTab()).toBe(null);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close b.ts');
    finish();
    expect(focusedTab()).toBe('src/c.ts');
  });

  it('lands after a draft is saved and closed', async () => {
    dirty = new Set(['src/b.ts']);
    let save = () => undefined as void;
    onSaveAndClose = path => new Promise<void>(resolve => { save = () => { dirty = new Set(); removeTab(path); resolve(); }; });
    render();
    pressClose('b.ts');
    act(() => button('Save and close').click());
    await act(async () => { save(); await Promise.resolve(); });
    expect(focusedTab()).toBe('src/c.ts');
  });

  it('moves nothing when the close is called off, even when another tab closes later', () => {
    dirty = new Set(['src/b.ts']);
    render();
    pressClose('b.ts');
    act(() => button('Keep editing').click());
    // A tab the host closes on its own (another window, a deleted file) does not pull focus.
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    removeTab('src/d.ts');
    expect(focusedTab()).toBe(null);
    expect(host.querySelector('[aria-label="Close b.ts"]')).not.toBeNull();
  });

  it('moves nothing when the tabs are only reordered', () => {
    onClose = () => { tabs = [...tabs].reverse(); render(); };
    render();
    pressClose('b.ts');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close b.ts');
  });

  it('leaves focus that a click elsewhere took', () => {
    onClose = path => { (document.querySelector('[aria-label="Close a.ts"]') as HTMLElement).focus(); removeTab(path); };
    render();
    pressClose('c.ts');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close a.ts');
  });
});
