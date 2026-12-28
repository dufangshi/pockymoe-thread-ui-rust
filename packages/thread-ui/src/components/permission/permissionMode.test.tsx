// @vitest-environment jsdom
import { act } from 'react';
import type { ModelOptionDto } from '@pockymoe/shared';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { ComposerModeChips } from '../composer/ComposerModeChip';
import { ComposerPermissionMenu } from '../composer/ComposerPermissionMenu';
import { offersAutoApproval, permissionModeOf, permissionSettings, type PermissionMode } from './permissionMode';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let host: HTMLDivElement;
beforeEach(() => { setLocale('en', false); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

it.each([
  ['yolo', null, 'full'], ['guarded', 'danger-full-access', 'full'], ['guarded', 'workspace-write', 'ask'], ['guarded', null, 'ask'], ['yolo', 'read-only', 'read'], ['auto', 'workspace-write', 'auto'],
] as const)('approval %s in sandbox %s is %s', (approvalMode, sandboxMode, mode) => {
  expect(permissionModeOf({ approvalMode, sandboxMode })).toBe(mode);
});

it('offers automatic approval only where the device says so, the model before the agent', () => {
  const models = [{ model: 'opus', autoApproval: true }, { model: 'old', autoApproval: false }, { model: 'any' }] as ModelOptionDto[];
  const offers = (agent: boolean | undefined) => ['opus', 'old', 'any', 'unknown'].map((model) => offersAutoApproval(agent, models, model));
  expect(offers(true)).toEqual([true, false, true, true]);
  expect(offers(undefined)).toEqual([true, false, false, false]);
  // Older Supervisors choose by the sandbox alone.
  expect(permissionSettings('ask')).toEqual({ sandboxMode: 'workspace-write' });
  expect(permissionSettings('auto')).toEqual({ approvalMode: 'auto' });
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

  it('lists automatic approval between the two where it is offered, or while it is in force', () => {
    const names = () => items().map((item) => item.querySelector('b')!.textContent);
    const menu = (value: PermissionMode, autoApproval: boolean) => act(() => root.render(<ComposerPermissionMenu value={value} agent="codex" autoApproval={autoApproval} open busy={false} iconButtonClassName="" menuClassName="" menuItemClassName="" onToggle={() => {}} onClose={() => {}} onChange={() => {}} />));
    menu('full', true);
    expect(names()).toEqual(['Full access', 'Auto-approve', 'Ask first']);
    menu('full', false);
    expect(names()).toEqual(['Full access', 'Ask first']);
    menu('auto', false);
    expect(names()).toEqual(['Full access', 'Auto-approve', 'Ask first']);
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
