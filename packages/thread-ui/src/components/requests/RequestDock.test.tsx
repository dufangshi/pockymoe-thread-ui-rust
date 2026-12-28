// @vitest-environment jsdom

import type { ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { setLocale } from '../../i18n';
import { isAwaited } from './awaitingReader';
import { RequestDock } from './RequestDock';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const ask = (id: string, itemId: string | null = null): ThreadActionRequestDto => ({
  id, kind: 'permissionRequest', title: `cmd ${id}`, description: `execute: cmd ${id}`, turnId: 'turn', itemId, createdAt: '2026-12-27T00:00:00Z', questions: [],
});
let root: Root;
let host: HTMLDivElement;
beforeEach(() => { setLocale('en', false); vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] }); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });
const show = async (props: ComponentProps<typeof RequestDock>) => { await act(async () => { root.render(<RequestDock {...props} />); }); };
const command = () => host.querySelector('.request-card-command')?.textContent;
const press = async (selector: string) => { await act(async () => { host.querySelector<HTMLButtonElement>(selector)!.click(); }); };
const settle = () => act(async () => { vi.advanceTimersByTime(500); });

it('shows one request at a time, oldest first, and pages through the rest', async () => {
  const onRespond = vi.fn();
  const requests = [ask('a'), ask('b'), ask('c')];
  await show({ requests, onRespond });
  expect(host.querySelector('.request-dock')!.getAttribute('aria-label')).toBe('3 requests waiting for you');
  expect(host.querySelectorAll('.request-card')).toHaveLength(1);
  expect(command()).toBe('cmd a');
  await press('[aria-label="Previous request"]');
  expect(command()).toBe('cmd c');
  // The reader turned to it, so it answers at once.
  await press('.request-card-button.is-once');
  expect(onRespond).toHaveBeenCalledWith('c', { allow: true });
  await show({ requests: requests.slice(0, 2), onRespond });
  expect(command()).toBe('cmd a');
});

it('does not take a second press for the request that moved up', async () => {
  const onRespond = vi.fn();
  await show({ requests: [ask('a'), ask('b')], onRespond });
  await settle();
  await press('.request-card-button.is-once');
  await show({ requests: [ask('b')], onRespond });
  await press('.request-card-button.is-once');
  expect(onRespond).toHaveBeenCalledTimes(1);
  await settle();
  await press('.request-card-button.is-once');
  expect(onRespond).toHaveBeenLastCalledWith('b', { allow: true });
});

it('folds to one line, and opens again for a new request', async () => {
  await show({ requests: [ask('a')], onRespond: vi.fn() });
  await press('[aria-label="Fold"]');
  expect(host.querySelector('.request-card')).toBeNull();
  expect(host.querySelector('.request-dock-folded')!.textContent).toContain('cmd a');
  await show({ requests: [ask('a'), ask('b')], onRespond: vi.fn() });
  expect(command()).toBe('cmd a');
});

it('says that a request was gone, then goes away', async () => {
  await show({ requests: [ask('a')], onRespond: async () => 'gone' as const });
  await settle();
  await press('.request-card-button.is-once');
  await show({ requests: [] });
  expect(host.querySelector('.request-dock-note')!.textContent).toContain('already answered elsewhere');
  await act(async () => { vi.advanceTimersByTime(6000); });
  expect(host.textContent).toBe('');
});

it('loads the change of an edit the running turn holds back, once', async () => {
  const load = vi.fn(async (itemId: string) => ({ id: `turn:${itemId}`, kind: 'fileChange', title: 'src/a.ts', text: '@@ -1 +1 @@\n-old\n+fresh' }) as never);
  const requests = [ask('edit', 'call-1')];
  await show({ requests, loadItemDetail: load });
  await show({ requests, loadItemDetail: load });
  expect(load).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledWith('call-1');
  expect(host.querySelector('.request-card-diff')!.textContent).toContain('fresh');
  // An item that is here with its body needs no loading.
  const items: ThreadHistoryItemDto[] = [{ id: 'turn:call-2', kind: 'fileChange', text: 'src/b.ts', detailText: '@@ -1 +1 @@\n-x\n+y' }];
  await show({ requests: [ask('known', 'call-2')], items, loadItemDetail: load });
  expect(load).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.request-card-diff')).not.toBeNull();
});

it('still asks when the change cannot be loaded', async () => {
  await show({ requests: [ask('edit', 'call-1')], loadItemDetail: async () => { throw new Error('gone'); } });
  expect(command()).toBe('cmd edit');
});

it('knows the item a request is about with or without its turn in front', () => {
  const reader = { waiting: true, asksFirst: true, items: ['call-1'] };
  expect(isAwaited(reader, 'call-1')).toBe(true);
  expect(isAwaited(reader, 'turn:call-1')).toBe(true);
  expect(isAwaited(reader, 'turn:other-call-1')).toBe(false);
});
