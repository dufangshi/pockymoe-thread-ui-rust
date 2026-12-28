// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { ComposerModeChips } from '../composer/ComposerModeChip';
import { ComposerPermissionMenu } from '../composer/ComposerPermissionMenu';
import { permissionModeOf, type PermissionMode } from './permissionMode';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let host: HTMLDivElement;
beforeEach(() => { setLocale('en', false); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

it.each([
  ['yolo', null, 'full'], ['guarded', 'danger-full-access', 'full'], ['guarded', 'workspace-write', 'ask'], ['guarded', null, 'ask'], ['yolo', 'read-only', 'read'],
] as const)('approval %s in sandbox %s is %s', (approvalMode, sandboxMode, mode) => {
  expect(permissionModeOf({ approvalMode, sandboxMode })).toBe(mode);
});

describe('the composer\'s permission menu', () => {
  const show = (value: PermissionMode, agent: string, open = true) => {
    const spies = { onToggle: vi.fn(), onClose: vi.fn(), onChange: vi.fn() };
    act(() => root.render(<ComposerPermissionMenu value={value} agent={agent} open={open} busy={false} iconButtonClassName="" menuClassName="" menuItemClassName="" {...spies} />));
    return spies;
  };
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')];

  it('names the mode on its key and says what asking first covers for this agent', () => {
    const spies = show('full', 'codex');
    const key = document.querySelector<HTMLButtonElement>('[data-permission]')!;
    expect(key.getAttribute('aria-label')).toBe('Permissions: Full access');
    expect(items().map((item) => [item.querySelector('b')!.textContent, item.getAttribute('aria-checked')])).toEqual([['Full access', 'true'], ['Ask first', 'false']]);
    expect(items()[1]!.textContent).toContain('asks before network access');
    act(() => items()[1]!.click());
    expect(spies.onChange).toHaveBeenCalledWith('ask');
    show('ask', 'claude');
    expect(items()[1]!.textContent).toContain('Asks before edits and most commands');
  });

  it('says that Codex asks more only from the next turn, while one runs', () => {
    const menu = (value: PermissionMode, agent: string, turnRunning: boolean) => {
      act(() => root.render(<ComposerPermissionMenu value={value} agent={agent} turnRunning={turnRunning} open busy={false} iconButtonClassName="" menuClassName="" menuItemClassName="" onToggle={() => {}} onClose={() => {}} onChange={() => {}} />));
      return items().map((item) => item.textContent!.includes('Applies from the next turn'));
    };
    expect(menu('full', 'codex', true)).toEqual([false, true]);
    expect(menu('full', 'codex', false)).toEqual([false, false]);
    expect(menu('full', 'claude', true)).toEqual([false, false]);
    expect(menu('ask', 'codex', true)).toEqual([false, false]);
  });

  it('lists read-only only while it is in force, and choosing the current mode just closes', () => {
    const spies = show('read', 'codex');
    expect(items().map((item) => item.querySelector('b')!.textContent)).toEqual(['Full access', 'Ask first', 'Read-only']);
    act(() => items()[2]!.click());
    expect(spies.onClose).toHaveBeenCalled();
    expect(spies.onChange).not.toHaveBeenCalled();
  });

  it('shows a mode below full access as a chip with a way back', () => {
    const onExit = vi.fn();
    act(() => root.render(<ComposerModeChips busy={false} permission={{ mode: 'ask', onExit }} />));
    expect(host.querySelector('[data-mode=permission]')!.textContent).toContain('Ask first');
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Restore full access"]')!.click());
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
