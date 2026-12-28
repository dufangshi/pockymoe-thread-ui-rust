/** @vitest-environment jsdom */
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ModelOptionDto, ReasoningEffortDto } from '@pockymoe/shared';
import { setLocale } from '../../i18n';
import type { PermissionMode } from '../permission/permissionMode';
import { ComposerSheetWindow } from './ComposerSheet';
import { ModelChip, PermissionChip } from './OptionChips';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement, root: Root, phone: boolean;
beforeEach(() => {
  phone = false; setLocale('en', false);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('639px'), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const efforts = ['low', 'high'].map((reasoningEffort) => ({ reasoningEffort, description: '' })) as ModelOptionDto['supportedReasoningEfforts'];
const models = ['a', 'b'].map((id) => ({ id, model: id, displayName: `Model ${id}`, supportedReasoningEfforts: efforts, defaultReasoningEffort: 'low', isDefault: id === 'a' })) as unknown as ModelOptionDto[];
function Form() {
  const dialog = useRef<HTMLDivElement>(null);
  const [model, setModel] = useState('a');
  const [effort, setEffort] = useState<ReasoningEffortDto | null>('low');
  const [permission, setPermission] = useState<PermissionMode>('full');
  return (
    <div ref={dialog} role="dialog">
      <ComposerSheetWindow.Provider value={dialog}>
        <ModelChip model={model} models={models} effort={effort} placeholder="Loading"
          onChange={(next) => { if (next.model) setModel(next.model); if (next.reasoningEffort !== undefined) setEffort(next.reasoningEffort); }} />
        <PermissionChip value={permission} agent="codex" onChange={setPermission} />
        <button type="button" id="elsewhere">Elsewhere</button>
      </ComposerSheetWindow.Provider>
    </div>
  );
}
const button = (name: RegExp) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((entry) => name.test(entry.getAttribute('aria-label') ?? ''))!;
const click = (node: Element) => act(() => (node as HTMLElement).click());

it('writes the current model, effort and permission on the buttons', () => {
  act(() => root.render(<Form />));
  expect(button(/^Model/).textContent).toBe('Model alow');
  expect(button(/^Permissions/).textContent).toBe('Full access');
  click(button(/^Model/));
  click([...document.querySelectorAll('[role=menuitemradio]')].find((row) => row.textContent?.includes('Model b'))!);
  expect(button(/^Model/).textContent).toBe('Model blow');
});

it('closes on Esc without letting the window close too, and on a press elsewhere', () => {
  act(() => root.render(<Form />));
  const seen = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
  document.addEventListener('keydown', seen, true);
  click(button(/^Permissions/));
  expect(document.querySelector('[role=menu]')).not.toBeNull();
  act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  document.removeEventListener('keydown', seen, true);
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(seen.mock.results[0]?.value).toBe(true);
  expect(document.activeElement).toBe(button(/^Permissions/));
  click(button(/^Permissions/));
  act(() => { host.querySelector('#elsewhere')!.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); });
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it('draws the phone sheet inside the modal window that opened it', () => {
  phone = true;
  act(() => root.render(<Form />));
  click(button(/^Model/));
  const layer = document.querySelector('.thread-context-sheet-layer')!;
  expect(layer.parentElement).toBe(host.querySelector('[role=dialog]'));
  expect(layer.getAttribute('popover')).toBe('manual');
});
