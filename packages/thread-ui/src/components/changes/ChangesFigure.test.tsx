// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChangesButton } from './ChangesFigure';
import { buildFileChanges, type FileChanges } from './fileChanges';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
let changes: FileChanges | null;
const listeners = new Set<() => void>();
const source = { subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, get: () => changes };
const set = (next: FileChanges | null) => act(async () => { changes = next; for (const listener of listeners) listener(); });
beforeEach(() => { changes = null; host = document.createElement('div'); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); });

it('says how much is uncommitted and leads to it, and shows nothing otherwise', async () => {
  const open = vi.fn();
  await act(async () => root.render(<ChangesButton link={{ source, open }} />));
  expect(host.innerHTML).toBe('');
  await set(buildFileChanges('/repo', [{ path: 'a.ts', change: 'modified' }, { path: 'b.ts', change: 'untracked' }], 11, 1));
  const button = host.querySelector('button')!;
  expect(button.textContent).toBe('+11−1');
  expect(button.getAttribute('aria-label')).toBe('2 files with uncommitted changes · +11 −1');
  await act(async () => button.click());
  expect(open).toHaveBeenCalledExactlyOnceWith();
  // Only a binary file: no lines to count.
  await set(buildFileChanges('/repo', [{ path: 'logo.png', change: 'modified' }]));
  expect(host.querySelector('button')!.textContent).toBe('1 file');
  await set(buildFileChanges('/repo', []));
  expect(host.innerHTML).toBe('');
});

it('closes the sheet it is in before it opens the changes', async () => {
  changes = buildFileChanges('/repo', [{ path: 'a.ts', change: 'modified' }], 0, 3);
  const calls: string[] = [];
  await act(async () => root.render(<ChangesButton tile link={{ source, open: () => calls.push('open') }} onOpen={() => calls.push('close')} />));
  expect(host.querySelector('svg')).not.toBeNull();
  expect(host.textContent).toBe('−3');
  await act(async () => host.querySelector('button')!.click());
  expect(calls).toEqual(['close', 'open']);
});
