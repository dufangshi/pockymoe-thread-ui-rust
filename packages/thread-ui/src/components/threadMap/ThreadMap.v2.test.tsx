/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { ThreadMap } from './ThreadMap';
import type { ThreadMapProps } from './types';
import type { ThreadMapDevice, ThreadMapThread } from './model';

const now = Date.parse('2026-11-01T12:00:00Z');
const thread = (key: string, days = 0, extra: Partial<ThreadMapThread> = {}): ThreadMapThread => ({ key, title: `Thread ${key}`, href: `/t/${key}`, running: false, turns: 4, activeMs: 0, lastActiveAt: new Date(now - days * 86_400_000).toISOString(), ...extra });
const makeDevices = (): ThreadMapDevice[] => [{ id: 'd', name: 'Mac Studio', state: 'ready', workspaces: [
  { id: 'w', label: 'Product', threads: [thread('a'), thread('b', 3), thread('old', 30)] },
  { id: 'other', label: 'Archive', threads: [thread('archive', 60)] },
] }];

describe('ThreadMap page', () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  let host: HTMLDivElement, root: Root;
  let resizeHandlers: (() => void)[];
  beforeEach(() => {
    setLocale('en', false);
    vi.spyOn(Date, 'now').mockReturnValue(now);
    resizeHandlers = [];
    vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resizeHandlers.push(callback); } observe() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
  const show = (props: Partial<ThreadMapProps> = {}) => act(() => root.render(<ThreadMap devices={makeDevices()} onOpen={vi.fn()} presentation="page" {...props} />));
  const click = (element: Element) => act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  const key = (element: Element, value: string) => act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })); });
  const tile = (id: string) => host.querySelector<HTMLElement>(`[data-map-id="thread:${id}"]:not(.thread-map-overflow-row)`)!;
  const link = (id: string) => tile(id).querySelector<HTMLAnchorElement>('a')!;

  it('opens the selected device workspaces directly and leaves the map drill-down alone', () => {
    const onNavigate = vi.fn();
    const devices = makeDevices();
    devices[0]!.href = '/devices/d/workspaces';
    show({ devices, onNavigate });
    const open = host.querySelector<HTMLAnchorElement>('.thread-map-device-open')!;
    expect(open.getAttribute('aria-label')).toContain('Mac Studio');
    click(open);
    expect(onNavigate).toHaveBeenCalledWith('/devices/d/workspaces');
    expect(host.querySelector('[data-map-id="device:d"]')).toBeTruthy();
  });

  const pending = (id: string, extra: Partial<ThreadMapDevice> = {}): ThreadMapDevice => ({ id, name: `Box ${id}`, state: 'loading', workspaces: [], ...extra });
  const block = (id: string) => host.querySelector<HTMLElement>(`[data-map-id="device:${id}"]`);
  const overlaps = (a: HTMLElement, b: HTMLElement) => {
    const r = (e: HTMLElement) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) });
    const p = r(a), q = r(b);
    return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  };

  it('shows every device at once, and fills a slow one in the same block when it answers', () => {
    show({ devices: [pending('fast'), pending('slow')] });
    expect(host.querySelector('.thread-map-skeleton')).toBeNull();
    const slow = block('slow')!;
    expect(slow.dataset.deviceState).toBe('loading');
    expect(slow.textContent).toContain('Box slow'); expect(slow.textContent).toContain('Loading…');
    expect(slow.textContent).not.toMatch(/0 threads/);
    expect(slow.querySelector('.thread-map-device-skeleton .request-pulse')).toBeTruthy();
    expect(host.querySelector('.thread-map-offline-strip')).toBeNull();
    expect(host.querySelector('.thread-map-dense-summary')!.textContent).toContain('—');
    expect(host.querySelector('.thread-map-progress')!.textContent).toBe('0/20 of 2 devices loaded');
    show({ devices: [pending('fast', { state: 'ready', workspaces: makeDevices()[0]!.workspaces }), pending('slow')] });
    expect(tile('a')).toBeTruthy(); expect(block('fast')!.dataset.deviceState).toBeUndefined();
    expect(block('slow')).toBe(slow); expect(slow.dataset.deviceState).toBe('loading');
    expect(overlaps(block('fast')!, slow)).toBe(false);
    expect(host.querySelector('.thread-map-progress .thread-opening-ring')).toBeTruthy();
    show({ devices: [pending('fast', { state: 'ready', workspaces: makeDevices()[0]!.workspaces }), pending('slow', { state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: [thread('late', 0, { turns: null, activeMs: null })] }] })] });
    expect(block('slow')).toBe(slow); expect(slow.dataset.deviceState).toBeUndefined();
    expect(tile('late')).toBeTruthy(); expect(host.querySelector('.thread-map-progress')).toBeNull();
  });

  it('names what a block header does and how its device stands, like the other map modes', () => {
    show({ devices: [...makeDevices(), pending('slow'), pending('bad', { state: 'error' })] });
    const name = (id: string) => host.querySelector(`[data-map-id="${id}"] .thread-map-section-head`)!.getAttribute('aria-label');
    expect(name('workspace:d:w')).toBe('Open Product · 3 threads');
    expect(name('device:d')).toBe('Open Mac Studio · Online · 4 threads');
    expect(name('device:slow')).toBe('Open Box slow · Online · Loading…');
    expect(name('device:bad')).toBe("Open Box bad · Couldn't load");
  });

  it('keeps blocks still under the pointer and fills a slow device in its own room', () => {
    const fast = pending('fast', { state: 'ready', workspaces: makeDevices()[0]!.workspaces });
    show({ stableLayout: true, devices: [fast, pending('slow'), pending('none')] });
    act(() => { host.querySelector('.thread-map-canvas')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    const at = tile('a').getAttribute('style'), room = block('slow')!.getAttribute('style');
    for (let i = 0; i < 2; i++) show({ stableLayout: true, devices: [fast, pending('slow', { state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: [thread('late')] }] }), pending('none', { state: 'ready' })] });
    expect(tile('late')).toBeTruthy(); expect(overlaps(tile('late'), block('slow')!)).toBe(true);
    expect(tile('a').getAttribute('style')).toBe(at); expect(block('slow')!.getAttribute('style')).toBe(room);
    // Found empty: it says so in place, and moves to the strip once the pointer has left.
    expect(block('none')!.dataset.deviceState).toBe('empty'); expect(block('none')!.textContent).toContain('No threads yet');
    expect(host.querySelector('.thread-map-offline-strip')).toBeNull();
  });

  it('offers Retry on a failed device without calling it online or empty', () => {
    const onRetry = vi.fn();
    show({ onRetry, devices: [...makeDevices(), pending('bad', { state: 'error', error: null })] });
    const bad = block('bad')!;
    expect(bad.dataset.deviceState).toBe('error'); expect(bad.textContent).toContain("Couldn't load");
    expect(bad.querySelector('.thread-map-device-state')).toBeNull();
    expect(host.querySelector('.thread-map-offline-strip')).toBeNull();
    expect(host.querySelector('.thread-map-progress .thread-opening-ring')).toBeNull();
    click(bad.querySelector('.thread-map-shell-retry')!); expect(onRetry).toHaveBeenCalledWith('bad');
    click(bad.querySelector('.thread-map-section-head')!);
    const notice = host.querySelector('.thread-map-notice')!;
    expect(notice.textContent).toContain("Couldn't load");
    click(notice.querySelector('.thread-map-shell-retry')!); expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('marks threads from an earlier read while it is repeated, and when that fails', () => {
    const onRetry = vi.fn(), cachedAt = new Date(now - 3 * 3_600_000).toISOString();
    show({ onRetry, devices: [{ ...makeDevices()[0]!, state: 'loading', cachedAt }] });
    expect(tile('a')).toBeTruthy(); expect(block('d')!.dataset.deviceState).toBeUndefined();
    expect(block('d')!.querySelector('.thread-map-freshness')!.getAttribute('title')).toBe('Cached 3 hr. ago · Updating; showing what was read before');
    show({ onRetry, devices: [{ ...makeDevices()[0]!, state: 'error', cachedAt, error: 'timed out' }] });
    expect(tile('a')).toBeTruthy();
    click(block('d')!.querySelector('.thread-map-freshness .error-mark')!);
    expect(document.querySelector('.error-mark-bubble')!.textContent).toContain('timed out');
    click(document.querySelector('.error-mark-retry')!); expect(onRetry).toHaveBeenCalledWith('d');
    click(block('d')!.querySelector('.thread-map-section-head')!);
    expect(host.querySelector('.thread-map-dense-toolbar .thread-map-freshness')).toBeTruthy();
    show({ onRetry, devices: makeDevices() }); expect(host.querySelector('.thread-map-freshness')).toBeNull();
  });

  it.each([['page', false], ['dialog', true], ['dialog', false]] as const)('tells a device list being read, failed and empty apart (%s, phone %s)', (presentation, phone) => {
    const onRetryList = vi.fn(), base = { presentation, phone, devices: [], onRetryList };
    show({ ...base, listState: 'loading' });
    expect(host.querySelector('.thread-map-skeleton')).toBeTruthy(); expect(host.textContent).not.toMatch(/0 threads|No threads yet/);
    show({ ...base, listState: 'error' });
    expect(host.querySelector('.thread-map-notice')!.textContent).toContain("Couldn't load your devices"); expect(host.textContent).not.toMatch(/0 threads/);
    click(host.querySelector('.thread-map-shell-retry')!); expect(onRetryList).toHaveBeenCalledOnce();
    show({ ...base, listState: 'ready' }); expect(host.querySelector('.thread-map-empty')!.textContent).toBe('No threads yet');
    show({ ...base, devices: makeDevices(), listState: 'error' });
    expect(tile('a')).toBeTruthy(); expect(host.querySelector('.thread-map-progress ~ .error-mark, .error-mark')).toBeTruthy();
  });

  it('gives the phone map the same shells, states and offline view', () => {
    const onRetry = vi.fn();
    const offline = pending('off', { state: 'offline', cachedAt: new Date(now - 3 * 3_600_000).toISOString(), workspaces: [{ id: 'c', label: 'Cached work', threads: [thread('cached')] }] });
    const devices = [...makeDevices(), pending('slow'), pending('bad', { state: 'error', error: 'refused' }), offline];
    const phone = { presentation: 'dialog' as const, phone: true, onRetry };
    show({ ...phone, devices });
    expect(tile('a')).toBeTruthy(); expect(block('slow')!.dataset.deviceState).toBe('loading'); expect(block('bad')!.dataset.deviceState).toBe('error');
    expect(host.querySelector('.thread-map-progress')!.textContent).toContain('1/3');
    click(block('bad')!.querySelector('.thread-map-shell-retry, .thread-map-zoom')!); expect(onRetry).toHaveBeenCalledWith('bad');
    show({ ...phone, devices, filterText: 'Thread a' });
    expect(tile('a')).toBeTruthy(); expect(tile('b')).toBeFalsy(); expect(block('slow')).toBeTruthy(); expect(block('bad')).toBeNull();
    show({ ...phone, devices });
    click(host.querySelector('.thread-map-strip-device[data-state="offline"] button')!);
    expect(tile('cached')).toBeTruthy(); expect(host.querySelector('.thread-map-cached-label')!.textContent).toBe('Cached 3 hr. ago');
    click(host.querySelector('.thread-map-cached-label button')!); expect(onRetry).toHaveBeenLastCalledWith('off');
  });

  it.each([false, true])('moves a dialog map only when a device arrives (reduced motion %s)', reduced => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));
    const animate = vi.fn(); Object.assign(HTMLElement.prototype, { animate });
    try {
      const phone = { presentation: 'dialog' as const, phone: true };
      show({ ...phone, devices: [...makeDevices(), pending('slow')] });
      show({ ...phone, devices: [...makeDevices(), pending('slow')], filterText: 'Thread b' });
      show({ ...phone, devices: [...makeDevices(), pending('slow')] });
      expect(animate).not.toHaveBeenCalled();
      show({ ...phone, devices: [...makeDevices(), pending('slow', { state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: [thread('late')] }] })] });
      expect(animate.mock.calls.length > 0).toBe(!reduced);
    } finally { Reflect.deleteProperty(HTMLElement.prototype, 'animate'); }
  });

  it.each([[1, 0, 'loading'], [1, 60, 'loading'], [1, 0, 'error'], [3, 3, 'loading'], [30, 0, 'loading']] as const)('gives a device with %s threads (%s days old) at least the room of one %s', (count, days, state) => {
    for (const [width, height] of [[1200, 700], [800, 560]] as const) {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
      const area = (id: string) => parseFloat(block(id)!.style.width) * parseFloat(block(id)!.style.height);
      const fast = pending('fast', { state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: Array.from({ length: count }, (_, i) => thread(`t${i}`, days, { turns: 0 })) }] });
      show({ devices: [fast, pending('slow', { state })], filterText: `${width}` });
      act(() => resizeHandlers.forEach(callback => callback()));
      expect(area('fast')).toBeGreaterThanOrEqual(area('slow'));
      expect(area('slow')).toBeGreaterThan(width * height * 0.1);
      expect(area('slow')).toBeLessThan(width * height * 0.5);
    }
  });

  it.each([[1200, 700], [700, 500], [390, 560]])('keeps every shell readable beside full devices at %s×%s', (width, height) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
    const big = pending('big', { state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: Array.from({ length: 200 }, (_, i) => thread(`t${i}`)) }] });
    show({ devices: [big, pending('s1'), pending('s2'), pending('bad', { state: 'error' })] });
    const shells = [...host.querySelectorAll<HTMLElement>('[data-device-state]')];
    expect(shells).toHaveLength(3);
    for (const shell of shells) { expect(parseFloat(shell.style.width)).toBeGreaterThanOrEqual(149.9); expect(parseFloat(shell.style.height)).toBeGreaterThanOrEqual(57.9); }
    expect(host.querySelector('.thread-map-dense-tile')).toBeTruthy();
  });

  it('defaults to all with icon-only two-state scope and filters historical threads with 2', () => {
    const scopeChanged = vi.fn(); show({ onScopeChange: scopeChanged });
    expect(host.querySelector('button[aria-pressed="true"]')?.getAttribute('aria-label')).toBe('All');
    expect(tile('a')).toBeTruthy(); expect(tile('old')).toBeTruthy(); expect(tile('archive')).toBeTruthy();
    expect(host.querySelectorAll('.thread-map-scope button')).toHaveLength(2);
    expect(host.querySelector('select')).toBeNull(); expect(host.querySelector('.thread-map-path')).toBeNull();
    key(host.querySelector('.thread-map')!, '2');
    expect(scopeChanged).toHaveBeenLastCalledWith('active'); expect(tile('b')).toBeFalsy(); expect(tile('old')).toBeFalsy();
    key(host.querySelector('.thread-map')!, '1');
    expect(scopeChanged).toHaveBeenLastCalledWith('all'); expect(tile('old')).toBeTruthy();
    expect(host.querySelector('[data-map-id="earlier:device:d"]')).toBeNull();
  });

  it('keeps filtering out of layout and Enter opens the first match; / focuses the field', () => {
    const devices = makeDevices(), onOpen = vi.fn();
    show({ devices, onOpen }); const before = tile('a').getAttribute('style');
    show({ devices, onOpen, filterText: 'Thread b' });
    expect(tile('a').dataset.dimmed).toBe('true'); expect(tile('b').dataset.dimmed).toBeUndefined();
    expect(tile('a').getAttribute('style')).toBe(before); expect(host.textContent).toContain('1 matches');
    key(link('b'), '/'); expect(document.activeElement).toBe(host.querySelector('input'));
    key(host.querySelector('input')!, 'Enter'); expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'b' }));
  });

  it('moves focus spatially and Space requests Quick Look', () => {
    const onQuickLook = vi.fn(); show({ onQuickLook, revealKey: 'b' });
    act(() => link('a').focus());
    const a = tile('a').style, b = tile('b').style;
    const ax = parseFloat(a.left) + parseFloat(a.width) / 2, ay = parseFloat(a.top) + parseFloat(a.height) / 2;
    const bx = parseFloat(b.left) + parseFloat(b.width) / 2, by = parseFloat(b.top) + parseFloat(b.height) / 2;
    key(link('a'), Math.abs(bx - ax) > Math.abs(by - ay) ? bx > ax ? 'ArrowRight' : 'ArrowLeft' : by > ay ? 'ArrowDown' : 'ArrowUp');
    expect(document.activeElement).toBe(link('b'));
    key(link('b'), ' '); expect(onQuickLook).toHaveBeenCalledWith('b');
    key(link('b'), 'Backspace'); expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('Mac Studio');
  });

  it('explicit scope changes reveal older members while pointer geometry is frozen', () => {
    show({ stableLayout: true });
    const canvas = host.querySelector('.thread-map-canvas')!;
    act(() => { canvas.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    key(host.querySelector('.thread-map')!, '2'); expect(tile('old')).toBeFalsy();
    key(host.querySelector('.thread-map')!, '1'); expect(tile('old')).toBeTruthy();
  });

  it('keeps a sparse historical workspace visible and navigates from its header', () => {
    show({ stableLayout: true });
    const space = host.querySelector('[data-map-id="workspace:d:other"] .thread-map-section-head')!;
    expect(space).toBeTruthy(); click(space);
    expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('Archive');
    expect(tile('archive')).toBeTruthy();
  });

  it('counts the level in view in its summary, not the whole account', () => {
    const devices = makeDevices();
    devices[0]!.workspaces[0]!.threads[0] = thread('a', 0, { running: true, priceEstimate: { totalUsd: 2, inputUsd: 1, cachedInputUsd: 0, cacheWriteInputUsd: 0, outputUsd: 1 },
      children: [thread('agent-1'), thread('agent-2')], agentThreads: 2 });
    devices[0]!.workspaces[1]!.threads[0] = thread('archive', 60, { priceEstimate: { totalUsd: 5, inputUsd: 5, cachedInputUsd: 0, cacheWriteInputUsd: 0, outputUsd: 0 } });
    show({ devices, stableLayout: true });
    const summary = () => [...host.querySelectorAll('.thread-map-dense-summary > span')].map(item => item.getAttribute('title'));
    // All devices: four conversations; agent threads are inside theirs, not counted beside them.
    expect(summary()).toEqual(['4 threads', '1 running', expect.stringMatching(/^API cost \$7/)]);
    click(host.querySelector('[data-map-id="workspace:d:other"] .thread-map-section-head')!);
    expect(summary()).toEqual(['1 thread', expect.stringMatching(/^API cost \$5/)]);
  });

  it('groups dense workspace rows in priority order and navigates across headers', () => {
    const onOpen = vi.fn(), onQuickLook = vi.fn();
    const threads = Array.from({ length: 600 }, (_, i) => ({ ...thread(`dense${i}`, 0, i < 2 ? { needsInput: { kind: 'input' } } : i === 2 ? { running: true } : i === 3 ? { unread: true, failed: true } : i === 4 ? { unread: true } : {}), agent: 'codex' }));
    const devices: ThreadMapDevice[] = [{ id: 'd', name: 'D', state: 'ready', workspaces: [{ id: 'w', label: 'W', threads }] }];
    show({ devices, scope: 'all', revealKey: 'dense0', currentKey: 'dense1', stableLayout: true, onOpen, onQuickLook });
    expect([...host.querySelectorAll('.thread-map-list-status-heading > span')].map(el => el.textContent)).toEqual(['Waiting for you', 'Running', 'Unread', 'Other']);
    const rows = host.querySelectorAll<HTMLElement>('.thread-map-list-row');
    expect(rows[0]!.querySelector('.thread-map-list-status-slot [data-status="waiting"]')).toBeTruthy();
    expect(rows[1]!.dataset.current).toBe('true');
    act(() => link('dense0').focus()); key(link('dense0'), 'ArrowDown'); expect(document.activeElement).toBe(link('dense1'));
    key(link('dense1'), 'ArrowDown'); expect(document.activeElement).toBe(link('dense2'));
    key(link('dense2'), 'ArrowUp'); expect(document.activeElement).toBe(link('dense1'));
    key(link('dense1'), ' '); expect(onQuickLook).toHaveBeenCalledWith('dense1');
    click(link('dense1')); expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: 'dense1' }));
  });

  it('keeps a focused workspace list and its scroll position through host hiding', () => {
    const devices: ThreadMapDevice[] = [{ id: 'd', name: 'D', state: 'ready', workspaces: [{ id: 'w', label: 'W', threads: Array.from({ length: 600 }, (_, i) => thread(`t${i}`)) }] }];
    show({ devices, scope: 'all', revealKey: 't0' });
    const list = host.querySelector<HTMLElement>('.thread-map-list-scroll')!;
    expect(list).toBeTruthy(); list.scrollTop = 240; host.hidden = true;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(0);
    act(() => resizeHandlers.forEach(callback => callback()));
    host.hidden = false;
    expect(host.querySelector('.thread-map-list-scroll')).toBe(list); expect(list.scrollTop).toBe(240);
  });

  it('populates an initially empty frozen map when async data arrives', () => {
    show({ devices: [], stableLayout: true });
    const canvas = host.querySelector('.thread-map-canvas')!;
    act(() => { canvas.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    show({ devices: makeDevices(), stableLayout: true });
    expect(tile('a')).toBeTruthy(); expect(host.querySelector('.thread-map-empty')).toBeNull();
  });

  it('reveals data arriving after an empty frozen map, including a new hidden device', () => {
    show({ devices: [], stableLayout: true, revealKey: 'late' });
    const canvas = host.querySelector('.thread-map-canvas')!;
    act(() => { canvas.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    const later: ThreadMapDevice = { id: 'late', name: 'Late device', state: 'ready', workspaces: [{ id: 'w', label: 'Late workspace', threads: [thread('late', 30)] }] };
    show({ devices: [...makeDevices(), later], stableLayout: true, revealKey: 'late' });
    expect(tile('late')).toBeTruthy(); expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('Late workspace');
  });


  it('puts zero-thread devices in the same bottom strip without a canvas rectangle', () => {
    show({ devices: [...makeDevices(), { id: 'empty', name: 'LuisMini2', state: 'ready', workspaces: [] }] });
    expect(host.querySelector('[data-map-id="device:empty"]')).toBeNull();
    expect(host.querySelector('.thread-map-offline-strip button')?.textContent).toContain('LuisMini2');
    click(host.querySelector('.thread-map-offline-strip button')!);
    expect(host.querySelector('.thread-map-empty')?.textContent).toBe('No threads yet');
    expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('LuisMini2');
  });

  it('shows offline devices at the end and opens their cached view', () => {
    const offline: ThreadMapDevice = { id: 'offline', name: 'Travel Mac', state: 'offline', cachedAt: new Date(now - 3 * 3_600_000).toISOString(), workspaces: [{ id: 'cached', label: 'Cached work', threads: [thread('cached')] }] };
    show({ devices: [...makeDevices(), offline], stableLayout: true });
    act(() => host.querySelector('.thread-map-canvas')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })));
    expect(tile('cached')).toBeFalsy();
    const row = host.querySelector('.thread-map-offline-strip button')!;
    expect(row.textContent).toContain('Travel MacOffline3 hr. agoCached');
    expect(row.querySelector('.thread-map-device-state')?.hasAttribute('data-offline')).toBe(true);
    click(row); expect(tile('cached')).toBeTruthy(); expect(host.querySelector('.thread-map-cached-label')?.textContent).toContain('Cached');
    click(host.querySelector('.thread-map-dense-toolbar > button')!);
    expect(tile('cached')).toBeFalsy(); expect(host.querySelector('.thread-map-offline-strip')?.textContent).toContain('Travel Mac');
  });

  it('marks waiting and unread independently and does not animate a waiting tile', () => {
    show({ devices: [{ ...makeDevices()[0]!, workspaces: [{ id: 'w', label: 'Product', threads: [thread('waiting', 60, { needsInput: { kind: 'approval' }, unread: true, running: true })] }] }] });
    expect(tile('waiting').hasAttribute('data-running')).toBe(false);
    expect(tile('waiting').querySelector('[data-status="waiting"]')?.getAttribute('aria-label')).toBe('Waiting for you');
    expect(tile('waiting').querySelector('[data-status="unread"]')).toBeTruthy();
  });

  it('shows folded agent requests as a waiting root tile instead of a running-only root', () => {
    show({ devices: [{ ...makeDevices()[0]!, workspaces: [{ id: 'w', label: 'Product', threads: [thread('parent', 0, { running: true, children: [thread('agent', 0, { needsInput: { kind: 'input' } })] })] }] }] });
    expect(tile('parent').querySelector('[data-status="waiting"]')).toBeTruthy();
    expect(tile('parent').hasAttribute('data-running')).toBe(false);
  });

  it('freezes layout under pointer/focus and reorders only 800ms after both leave', () => {
    vi.useFakeTimers();
    const devices = makeDevices(); show({ devices, scope: 'all', stableLayout: true });
    const canvas = host.querySelector('.thread-map-canvas')!;
    act(() => { canvas.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    const before = tile('a').getAttribute('style');
    const changed = [{ ...devices[0]!, workspaces: [{ ...devices[0]!.workspaces[0]!, threads: [thread('a'), thread('b', 0, { turns: 900 }), thread('old', 30)] }] }];
    show({ devices: changed, scope: 'all', stableLayout: true });
    // Removed workspaces also wait for thaw, keeping the tile under the pointer fixed.
    expect([...host.querySelectorAll('.thread-map-tile')].map(n => n.getAttribute('data-map-id'))).toEqual(['thread:a', 'thread:b', 'thread:old', 'thread:archive']);
    expect(tile('a').getAttribute('style')).toBe(before);
    act(() => link('a').focus());
    act(() => { canvas.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })); vi.advanceTimersByTime(800); });
    expect([...host.querySelectorAll('.thread-map-tile')][0]).toBe(tile('a'));
    act(() => { (document.activeElement as HTMLElement).blur(); vi.advanceTimersByTime(799); });
    expect([...host.querySelectorAll('.thread-map-tile')][0]).toBe(tile('a'));
    act(() => vi.advanceTimersByTime(1));
    expect([...host.querySelectorAll('.thread-map-tile')][0]).toBe(tile('b'));
    expect(tile('archive')).toBeFalsy();
  });

  it('reveals compressed threads without status animation on data refresh', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const devices = makeDevices();
    show({ devices, revealKey: 'old' });
    expect(tile('old')).toBeTruthy();
    expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('Product');
    expect(tile('old').dataset.pulse).toBeUndefined();
    act(() => tile('old').dispatchEvent(new Event('animationend', { bubbles: true })));
    show({ devices: [...devices], revealKey: 'old' });
    expect(tile('old').dataset.pulse).toBeUndefined();
  });

  it('reveals a device from the host Devices page without animating its cached canvas', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    show({ revealKey: 'device:d' });
    expect(host.querySelector('.thread-map-crumbs [aria-current]')?.textContent).toBe('Mac Studio');
    expect(host.querySelector<HTMLElement>('.thread-map-canvas')?.dataset.pulse).toBeUndefined();
  });

  it('keeps waiting static across repeated status updates', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const devices = [{ ...makeDevices()[0]!, workspaces: [{ id: 'w', label: 'Product', threads: [thread('waiting', 0, { needsInput: { kind: 'input' } })] }] }];
    show({ devices, pulseKeys: ['waiting'] });
    expect(tile('waiting').dataset.pulse).toBeUndefined();
    act(() => tile('waiting').dispatchEvent(new Event('animationend', { bubbles: true })));
    show({ devices, pulseKeys: ['waiting'] }); expect(tile('waiting').dataset.pulse).toBeUndefined();
    show({ devices, pulseKeys: [] }); show({ devices, pulseKeys: ['waiting'] }); expect(tile('waiting').dataset.pulse).toBeUndefined();
  });

  it('consumes event pulses while a persistent page is hidden', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const devices = makeDevices(); host.hidden = true;
    show({ devices, pulseKeys: ['a'] }); expect(tile('a').dataset.pulse).toBeUndefined();
    host.hidden = false; show({ devices, pulseKeys: ['a'] }); expect(tile('a').dataset.pulse).toBeUndefined();
  });

  it('renders cached threads during a quiet loading refresh', () => {
    show({ devices: [{ ...makeDevices()[0]!, state: 'loading' }] });
    expect(tile('a')).toBeTruthy();
    expect(host.querySelector('.thread-map-empty')).toBeNull();
  });

  it('does not drag-dismiss a page even when a host supplies onDismiss', () => {
    vi.useFakeTimers(); const onDismiss = vi.fn(); show({ onDismiss });
    const canvas = host.querySelector('.thread-map-canvas')!;
    const send = (type: string, y: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: 100, clientY: y }], changedTouches: [{ clientX: 100, clientY: y }] });
      act(() => canvas.dispatchEvent(event));
    };
    send('touchstart', 100); send('touchmove', 300); send('touchend', 300);
    act(() => vi.runAllTimers()); expect(onDismiss).not.toHaveBeenCalled();
    expect(host.querySelector('[data-slot="dialog-close"]')).toBeNull();
  });

  it('keeps the device menu keyboard contract, including focus restoration', () => {
    const selected = vi.fn(); show({ deviceExtras: { d: { latencyMs: 12, runtimeVersion: '0.13.41', updateAvailable: true, runningCount: 2, waitingCount: 1, todayCostUsd: 1.23, metrics: 'CPU 8% · RAM 4 GB', menuItems: [{ id: 'detail', label: 'Details', onSelect: selected }, { id: 'update', label: 'Check update', onSelect: vi.fn() }] } } });
    const trigger = host.querySelector<HTMLButtonElement>('.thread-map-device-menu-button')!; click(trigger);
    const menu = document.querySelector('[role="menu"]')!;
    expect(document.activeElement?.textContent).toBe('Details'); key(document.activeElement!, 'ArrowDown'); expect(document.activeElement?.textContent).toBe('Check update');
    key(document.activeElement!, 'Escape'); expect(document.querySelector('[role="menu"]')).toBeNull(); expect(document.activeElement).toBe(trigger);
    expect(menu).toBeTruthy();
  });
});
