/** @vitest-environment jsdom */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { GroupedThreadTabs } from './GroupedThreadTabs';
import { ThreadOpeningBar, ThreadOpeningSkeleton } from './ThreadOpeningIndicator';
import { ThreadMap } from './threadMap/ThreadMap';
import type { ThreadMapDevice } from './threadMap/model';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<{ root: Root; host: HTMLElement }> = [];
function mount(element: ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  mounted.push({ root, host });
  act(() => { root.render(element); });
  return {
    host,
    rerender(next: ReactElement) {
      act(() => { root.render(next); });
    },
  };
}

afterEach(() => {
  while (mounted.length) {
    const entry = mounted.pop()!;
    act(() => { entry.root.unmount(); });
    entry.host.remove();
  }
  setLocale('en');
});

describe('ThreadOpeningBar', () => {
  it('renders nothing while inactive and shows progressbar + static label when active', () => {
    const { host, rerender } = mount(<ThreadOpeningBar active={false} />);
    expect(host.firstChild).toBeNull();

    rerender(<ThreadOpeningBar active />);
    const bar = host.querySelector('[data-testid="thread-opening-bar"]')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('[data-testid="thread-opening-static-label"]')?.textContent).toBe('Opening…');

    setLocale('zh-CN');
    rerender(<ThreadOpeningBar active />);
    expect(host.querySelector('[data-testid="thread-opening-static-label"]')?.textContent).toBe('正在打开…');
  });
});

describe('ThreadOpeningSkeleton', () => {
  it('renders known thread metadata and transcript skeleton inside the scroll container', () => {
    const { host } = mount(
      <ThreadOpeningSkeleton
        meta={{
          title: 'Deploy worker fix',
          agent: 'codex',
          status: 'running',
          deviceLabel: 'Work Mac',
          workspaceLabel: 'remoteCodex',
        }}
      />,
    );

    expect(host.querySelector('[data-testid="thread-scroll-container"]')).toBeTruthy();
    const skeleton = host.querySelector('[data-testid="thread-loading-skeleton"]')!;
    expect(skeleton.className).toContain('thread-loading-indicator');
    expect(skeleton.getAttribute('role')).toBe('status');
    expect(skeleton.getAttribute('aria-busy')).toBe('true');
    expect(skeleton.textContent).toContain('Deploy worker fix');
    expect(skeleton.textContent).toContain('Work Mac · remoteCodex');
    expect(host.querySelector('.thread-map-agent[data-agent="codex"]')).toBeTruthy();
    expect(host.querySelector('.matter-status-dot[data-status="running"]')).toBeTruthy();
    expect(host.querySelector('.thread-loading-ring')).toBeTruthy();
    expect(host.querySelectorAll('.thread-opening-skeleton-bar').length).toBeGreaterThanOrEqual(6);
  });

  it('renders placeholder title/meta bars when metadata is not yet known', () => {
    const { host } = mount(<ThreadOpeningSkeleton />);
    expect(host.querySelector('.thread-opening-skeleton-title-bar')).toBeTruthy();
    expect(host.querySelector('.thread-opening-skeleton-meta-bar')).toBeTruthy();
  });
});

describe('openingKey feedback and duplicate-click guard', () => {
  const devices: ThreadMapDevice[] = [
    {
      id: 'dev-1',
      name: 'Work Mac',
      state: 'ready',
      workspaces: [
        {
          id: 'ws-1',
          label: 'remoteCodex',
          threads: [
            { key: 'dev-1:t-1', title: 'Alpha thread', href: '/devices/dev-1/threads/t-1', turns: 4, activeMs: 1000, running: false, agent: 'codex' },
            { key: 'dev-1:t-2', title: 'Beta thread', href: '/devices/dev-1/threads/t-2', turns: 3, activeMs: 500, running: false, agent: 'claude' },
          ],
        },
      ],
    },
  ];

  it('marks the opening dense map tile when openingKey updates, ignores a duplicate click, and allows superseding with another tile', () => {
    const origResizeObserver = globalThis.ResizeObserver;
    const origClientW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    const origClientH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 900 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 600 });
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      const onOpen = vi.fn();
      const { host, rerender } = mount(
        <ThreadMap devices={devices} presentation="page" openingKey={null} onOpen={onOpen} />,
      );

      let tile1 = host.querySelector('[data-map-id="thread:dev-1:t-1"]')!;
      expect(tile1.hasAttribute('data-opening')).toBe(false);

      // Verify memoized DenseTile and DenseTileContent re-render when openingKey changes.
      rerender(<ThreadMap devices={devices} presentation="page" openingKey="dev-1:t-1" onOpen={onOpen} />);
      tile1 = host.querySelector('[data-map-id="thread:dev-1:t-1"]')!;
      const tile2 = host.querySelector('[data-map-id="thread:dev-1:t-2"]')!;
      expect(tile1.hasAttribute('data-opening')).toBe(true);
      expect(tile1.getAttribute('aria-busy')).toBe('true');
      expect(tile1.querySelector('.thread-opening-ring')).toBeTruthy();
      expect(tile2.hasAttribute('data-opening')).toBe(false);

      act(() => { tile1.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
      expect(onOpen).not.toHaveBeenCalled();

      act(() => { tile2.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen.mock.calls[0]![0].key).toBe('dev-1:t-2');
    } finally {
      globalThis.ResizeObserver = origResizeObserver;
      if (origClientW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientW);
      else delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
      if (origClientH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientH);
      else delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
    }
  });

  it('marks the opening tab and ignores duplicate clicks while allowing another tab to supersede', () => {
    const onNavigate = vi.fn();
    const { host } = mount(
      <GroupedThreadTabs
        threads={[
          { key: 'dev-1:t-1', title: 'Alpha', subtitle: 'ws', href: '/devices/dev-1/threads/t-1', status: 'idle', favorite: false },
          { key: 'dev-1:t-2', title: 'Beta', subtitle: 'ws', href: '/devices/dev-1/threads/t-2', status: 'idle', favorite: false },
        ]}
        currentKey="dev-1:t-2"
        openingKey="dev-1:t-1"
        onNavigate={onNavigate}
      />,
    );

    const tabs = [...host.querySelectorAll<HTMLAnchorElement>('.matter-group-tab')];
    expect(tabs[0]!.hasAttribute('data-opening')).toBe(true);
    expect(tabs[0]!.getAttribute('aria-busy')).toBe('true');
    expect(tabs[0]!.querySelector('.thread-opening-ring')).toBeTruthy();

    act(() => { tabs[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
    expect(onNavigate).not.toHaveBeenCalled();

    act(() => { tabs[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
    expect(onNavigate).toHaveBeenCalledWith('/devices/dev-1/threads/t-2');
  });
});
