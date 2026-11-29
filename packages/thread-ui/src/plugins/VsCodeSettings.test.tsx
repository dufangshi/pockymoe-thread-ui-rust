/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { PluginProvider, type PluginProviderAdapter } from './PluginProvider';
import { VsCodeSettings } from './VsCodeSettings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
beforeEach(() => {
  setLocale('en', false);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const status = (state: string, extra: Record<string, unknown> = {}) => ({ output: { state, version: '1.109.5', installed: state === 'stopped' || state === 'running', ...extra } });
async function show(run: PluginProviderAdapter['runPluginAction']) {
  const load = vi.fn().mockResolvedValue({ revision: 2, values: { idleMinutes: 15 } });
  const save = vi.fn().mockImplementation(async (s: { revision: number; values: Record<string, unknown> }) => ({ revision: s.revision + 1, values: s.values }));
  await act(async () => root.render(
    <PluginProvider adapter={{ fetchPlugins: () => [], runPluginAction: run! }} builtinPlugins={[]}>
      <VsCodeSettings pluginId="pockymoe.vscode" load={load} save={save} />
    </PluginProvider>,
  ));
  await act(async () => {});
  return { load, save };
}
const button = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent === name) as HTMLButtonElement | undefined;

it('installs from the device and shows each state by name', async () => {
  const run = vi.fn()
    .mockResolvedValueOnce(status('notInstalled'))
    .mockResolvedValueOnce(status('installing'));
  await show(run);
  expect(container.textContent).toContain('Not installed');
  expect(container.textContent).toContain('openvscode-server 1.109.5 (MIT)');
  expect(container.textContent).toContain('0.5–1 GB');
  await act(async () => button('Install')!.click());
  expect(run).toHaveBeenLastCalledWith('pockymoe.vscode', 'install', {});
  expect(container.textContent).toContain('Installing…');
  expect(button('Install')!.disabled).toBe(true);
});

it('asks before removing, and saves the idle period', async () => {
  const run = vi.fn().mockResolvedValue(status('running'));
  const { save } = await show(run);
  expect(container.textContent).toContain('Running');
  await act(async () => button('Remove')!.click());
  // The shared confirmation, not window.confirm; cancelling removes nothing.
  const dialog = document.querySelector('[role="alertdialog"], [role="dialog"]');
  expect(dialog?.textContent).toContain('Remove VS Code from this device?');
  await act(async () => ([...document.querySelectorAll('button')].find(b => b.textContent === 'Cancel') as HTMLButtonElement).click());
  expect(run).not.toHaveBeenCalledWith('pockymoe.vscode', 'remove', {});

  const input = container.querySelector('input[type="number"]') as HTMLInputElement;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, '30');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Save')!.click());
  expect(save).toHaveBeenCalledWith({ revision: 2, values: { idleMinutes: 30 } });
  expect(container.textContent).toContain('Saved');
});
