/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThreadWorkspaceLayout } from './ThreadWorkspaceLayout';
import { PersistentWorkbenchNavigation } from './MatterWorkbench';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mockViewport(mobile: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('max-width') ? mobile : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function mockViewportWidth(width: number) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn((query: string) => {
      const maxWidth = /max-width:\s*(\d+)px/.exec(query)?.[1];
      return {
        matches: maxWidth ? width <= Number(maxWidth) : false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    }),
  });
}

function render(node: ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  flushSync(() => {
    root?.render(node);
  });
  return container;
}

function renderLayout() {
  return render(
    <ThreadWorkspaceLayout
      threads={[]}
      status={{
        state: 'ready',
        transport: 'sdk',
        lastStartedAt: null,
        lastError: null,
        restartCount: 0,
      }}
      workspaceContent={<div data-testid="workspace-content">Workspace</div>}
    >
      <div data-testid="chat-content">Chat</div>
    </ThreadWorkspaceLayout>,
  );
}

function renderLayoutWithActions() {
  return render(
    <ThreadWorkspaceLayout
      threads={[]}
      status={{
        state: 'ready',
        transport: 'sdk',
        lastStartedAt: null,
        lastError: null,
        restartCount: 0,
      }}
      threadActionsButton={
        <button type="button" aria-label="Thread actions">
          Actions
        </button>
      }
      workspaceContent={<div data-testid="workspace-content">Workspace</div>}
    >
      <div data-testid="chat-content">Chat</div>
    </ThreadWorkspaceLayout>,
  );
}

  afterEach(() => {
    if (root) {
      flushSync(() => {
        root?.unmount();
      });
    }
    root = null;
    container?.remove();
    container = null;
    vi.restoreAllMocks();
  });

describe('ThreadWorkspaceLayout', () => {
  beforeEach(() => {
    mockViewport(false);
  });



  it('defaults desktop thread entry to chat with workspace collapsed', () => {
    const element = renderLayout();

    expect(element.querySelector('[data-testid="chat-content"]')).toBeTruthy();
    expect(
      element.querySelector('[data-testid="workspace-content"]'),
    ).toBeNull();
    expect(
      element.querySelector('[aria-label="Expand workspace"]'),
    ).toBeTruthy();
  });

  it('reveals the desktop workspace when a file focus request arrives', async () => {
    const status = {
      state: 'ready' as const,
      transport: 'sdk' as const,
      lastStartedAt: null,
      lastError: null,
      restartCount: 0,
    };
    const layout = (workspaceRevealRequestKey?: number) => (
      <ThreadWorkspaceLayout
        threads={[]}
        status={status}
        workspaceContent={<div data-testid="workspace-content">Workspace</div>}
        {...(workspaceRevealRequestKey !== undefined
          ? { workspaceRevealRequestKey }
          : {})}
      >
        <div data-testid="chat-content">Chat</div>
      </ThreadWorkspaceLayout>
    );
    const element = render(layout());

    expect(
      element.querySelector('[data-testid="workspace-content"]'),
    ).toBeNull();

    await act(async () => {
      root?.render(layout(1));
    });

    expect(
      element.querySelector('[data-testid="workspace-content"]'),
    ).toBeTruthy();
    expect(element.querySelector('[aria-label="Expand workspace"]')).toBeNull();
  });

  it('defaults mobile thread entry to chat while keeping workspace switchable', () => {
    mockViewport(true);
    const element = renderLayout();

    expect(element.querySelector('[data-testid="chat-content"]')).toBeTruthy();
    expect(
      element.querySelector('[data-testid="workspace-content"]'),
    ).toBeNull();
    expect(element.querySelector('.thread-mobile-chat-hidden')).toBeNull();
    expect(
      element.querySelector('.thread-mobile-workspace-hidden'),
    ).toBeTruthy();
    const showWorkspace = element.querySelector<HTMLButtonElement>('[aria-label="Show workspace"]');
    expect(showWorkspace).toBeTruthy();
    flushSync(() => showWorkspace!.click());
    expect(element.querySelector('[data-testid="workspace-content"]')).toBeTruthy();
    expect(element.querySelector('.thread-mobile-chat-hidden')).toBeTruthy();
  });

  it('renders thread actions in the mobile topbar', () => {
    mockViewport(true);
    const element = renderLayoutWithActions();

    expect(element.querySelector('[aria-label="Thread actions"]')).toBeTruthy();
  });

  it('puts mobile navigation first and settings in the expanded rail header', () => {
    mockViewport(true);
    const element = render(
      <ThreadWorkspaceLayout threads={[]} status={{ state: 'ready', transport: 'sdk', lastStartedAt: null, lastError: null, restartCount: 0 }} currentThreadLabel="A long thread title" globalSettingsContent={<div>Host settings</div>}>
        <div>Chat</div>
      </ThreadWorkspaceLayout>,
    );
    const topbar = element.querySelector('.thread-topbar-row')!;
    const open = topbar.querySelector<HTMLButtonElement>('[aria-label="Open rooms"]')!;
    expect(topbar.querySelector('button')).toBe(open);
    expect(topbar.querySelector('[aria-label="Open settings"]')).toBeNull();
    expect(topbar.querySelector('h1 button')).toBeNull();
    expect(topbar.querySelector('h1')?.textContent).toBe('A long thread title');
    expect(element.querySelector('.thread-rooms-rail-header [aria-label="Open settings"]')).toBeTruthy();
    flushSync(() => open.click());
    expect(open.getAttribute('aria-expanded')).toBe('true');
    flushSync(() => element.querySelector<HTMLButtonElement>('[aria-label="Close rooms"]')!.click());
    expect(open.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps desktop settings in the topbar', () => {
    const element = render(
      <ThreadWorkspaceLayout threads={[]} status={{ state: 'ready', transport: 'sdk', lastStartedAt: null, lastError: null, restartCount: 0 }} globalSettingsContent={<div>Host settings</div>}>
        <div>Chat</div>
      </ThreadWorkspaceLayout>,
    );
    expect(element.querySelector('.thread-topbar-row [aria-label="Open settings"]')).toBeTruthy();
    expect(element.querySelector('.thread-rooms-rail-header [aria-label="Open settings"]')).toBeNull();
    expect(element.querySelector('[aria-label="Open rooms"]')).toBeNull();
  });

  it('uses a switchable workspace focus view at tablet widths', () => {
    mockViewportWidth(900);
    const element = renderLayout();

    expect(element.querySelector('[data-testid="chat-content"]')).toBeTruthy();
    // The workspace is lazy-mounted on first use, on mobile and tablet alike.
    expect(element.querySelector('[data-testid="workspace-content"]')).toBeNull();

    flushSync(() => {
      element
        .querySelector<HTMLButtonElement>('[aria-label="Show workspace"]')
        ?.click();
    });

    expect(
      element
        .querySelector('[data-testid="workspace-content"]')
        ?.closest('.block'),
    ).toBeTruthy();
    expect(
      element
        .querySelector('[data-testid="chat-content"]')
        ?.closest('.hidden'),
    ).toBeTruthy();
  });

  it('shows the complete usage summary without truncating it', () => {
    const usage =
      'in 143k / out 27 / cache read 119k / cache write 23.9k / cost $0.072';
    const element = render(
      <ThreadWorkspaceLayout
        threads={[]}
        currentWorkspaceLabel="el-agente-cloud-infrastructure"
        harnessLabel="Grok Build"
        sessionLabel="session-1"
        usageLabel={usage}
        status={{
          state: 'ready',
          transport: 'sdk',
          lastStartedAt: null,
          lastError: null,
          restartCount: 0,
        }}
      >
        <div>Chat</div>
      </ThreadWorkspaceLayout>,
    );

    const topbarMetadata = element.querySelector<HTMLButtonElement>(
      '[title="Session and usage"]',
    );
    expect(topbarMetadata?.textContent).toContain(
      'Grok Build·el-agente-cloud-infrastructure',
    );
    expect(topbarMetadata?.textContent).not.toContain('Room');

    flushSync(() => {
      element
        .querySelector<HTMLButtonElement>('[title="Session and usage"]')
        ?.click();
    });
    const usageValue = element.querySelector(
      '[title="Session token usage and estimated cost"] span:last-child',
    );
    expect(usageValue?.textContent).toBe(usage);
    expect(usageValue?.className).toContain('whitespace-normal');
    expect(usageValue?.className).not.toContain('truncate');
  });

  it('renders host-provided new chat dialog content', () => {
    const element = render(
      <ThreadWorkspaceLayout
        threads={[]}
        status={{
          state: 'ready',
          transport: 'sdk',
          lastStartedAt: null,
          lastError: null,
          restartCount: 0,
        }}
        currentWorkspaceId="workspace-1"
        workspaceContent={<div data-testid="workspace-content">Workspace</div>}
        renderNewThreadDialogContent={({ currentWorkspaceId }) => (
          <div data-testid="host-new-thread-form">
            Host form for {currentWorkspaceId}
          </div>
        )}
      >
        <div data-testid="chat-content">Chat</div>
      </ThreadWorkspaceLayout>,
    );

    const button = element.querySelector('[title="New thread"]');
    expect(button).toBeTruthy();
    flushSync(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(
      document.querySelector('[data-testid="host-new-thread-form"]')
        ?.textContent,
    ).toContain('workspace-1');
    expect(document.querySelector('[aria-label="Chat name"]')).toBeNull();
  });

  it('hides multi-thread navigation in embedded single-thread layouts', () => {
    mockViewport(true);
    const element = render(
      <ThreadWorkspaceLayout
        threads={[]}
        status={{
          state: 'ready',
          transport: 'sdk',
          lastStartedAt: null,
          lastError: null,
          restartCount: 0,
        }}
        hideRoomsRail
        workspaceContent={<div data-testid="workspace-content">Workspace</div>}
      >
        <div data-testid="chat-content">Chat</div>
      </ThreadWorkspaceLayout>,
    );

    expect(element.querySelector('.thread-rooms-rail')).toBeNull();
    expect(element.querySelector('[aria-label="Open rooms"]')).toBeNull();
    expect(element.querySelector('[title="New thread"]')).toBeNull();
    expect(element.querySelector('.thread-shell-frame')?.className).toContain(
      'is-rail-hidden',
    );
  });
});

describe('single New Chat dialog', () => {
  it.each([
    { layout: 'legacy', mobile: false },
    { layout: 'legacy', mobile: true },
    { layout: 'workbench', mobile: false },
    { layout: 'workbench', mobile: true },
    { layout: 'persistent', mobile: false },
  ])('opens one accessible form and restores each opener ($layout, mobile=$mobile)', async ({ layout, mobile }) => {
    mockViewport(mobile);
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.setItem('pockymoe.phoneDock', 'off');
    const thread = { key: 'local:one', title: 'Thread', subtitle: 'Thread', status: 'idle' as const, href: '/threads/one', favorite: false };
    const workbench = layout === 'legacy' ? undefined : {
      threads: [thread], workspaceThreads: [thread], currentKey: thread.key, activeView: 'chat' as const, terminalEnabled: false,
      onViewChange() {}, onSearch() {}, workspacePath: '', favorite: false,
      onToggleFavorite() {}, onNavigate() {}, notifications: [], unreadCount: 0, onReadNotifications() {},
    };
    const page = <ThreadWorkspaceLayout threads={[]} status={null} {...(workbench ? { workbench } : {})}
      renderNewThreadDialogContent={({ close }) => <form>
        <input aria-label="Creation draft" />
        <button type="button" onClick={close}>Cancel creation</button>
      </form>}><p>Conversation</p></ThreadWorkspaceLayout>;
    await act(async () => { render(layout === 'persistent' ? <PersistentWorkbenchNavigation>{page}</PersistentWorkbenchNavigation> : page); });
    const triggers = [...document.querySelectorAll<HTMLButtonElement>('button[title="New thread"]')];
    expect(triggers.length).toBeGreaterThan(0);
    if (layout === 'workbench' && !mobile) expect(triggers).toHaveLength(2);
    for (const trigger of triggers) {
      await act(async () => { trigger.focus(); trigger.click(); });
      const dialogs = document.querySelectorAll<HTMLElement>('[data-testid="create-thread-dialog"]');
      expect(dialogs).toHaveLength(1);
      const dialog = dialogs[0]!;
      expect(dialog.getAttribute('aria-hidden')).not.toBe('true');
      expect(document.getElementById(trigger.getAttribute('aria-controls')!)).toBe(dialog);
      expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('New thread');
      expect(document.activeElement).toBe(dialog.querySelector('input'));
      await act(async () => { dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
      expect(document.querySelector('[data-testid="create-thread-dialog"]')).toBeNull();
      await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
    }
  });
});


describe('host-restricted navigation', () => {
  it.each([false, true])('allows creation and hides home and settings while retaining child navigation (mobile=%s)', mobile => {
    mockViewport(mobile);
    Element.prototype.scrollIntoView = vi.fn();
    const host = render(<ThreadWorkspaceLayout threads={[]} status={null}
      restrictedNavigation
      workspaceReturnHref="/workspaces" settingsSections={[{ id: 'global', label: 'Management', content: <p>Settings</p> }]}
      getNewThreadHref={() => '/threads/new'}
      workbench={{ threads: [{ key: 'local:child', title: 'Child', subtitle: 'Child thread', status: 'idle', href: '/threads/child', favorite: false }],
        currentKey: 'local:child', activeView: 'chat', terminalEnabled: false, onViewChange: () => {}, onSearch: () => {}, workspacePath: '/project', favorite: false,
        onToggleFavorite: () => {}, onNavigate: () => {}, notifications: [], unreadCount: 0, onReadNotifications: () => {} }}>
      <p>Child conversation</p>
    </ThreadWorkspaceLayout>);
    expect(host.querySelector('a[href="/workspaces"]')).toBeNull();
    expect(host.querySelector('button[title="New thread"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="settings-dialog"]')).toBeNull();
    expect(host.querySelector('button[aria-label="Open settings"]')).toBeNull();
    expect(host.querySelector('a[href="/threads/child"]')).not.toBeNull();
    expect(host.textContent).toContain('Child conversation');
  });

  it.each([false, true])('keeps the host-scoped settings under restricted navigation (mobile=%s)', (mobile) => {
    mockViewport(mobile);
    Element.prototype.scrollIntoView = vi.fn();
    const host = render(<ThreadWorkspaceLayout threads={[]} status={null}
      restrictedNavigation scopedSettings
      workspaceReturnHref="/workspaces" settingsSections={[{ id: 'preferences', label: 'Preferences', content: <p>Theme</p> }]}
      getNewThreadHref={() => '/threads/new'}
      workbench={{ threads: [{ key: 'local:child', title: 'Child', subtitle: 'Child thread', status: 'idle', href: '/threads/child', favorite: false }],
        currentKey: 'local:child', activeView: 'chat', terminalEnabled: false, onViewChange: () => {}, onSearch: () => {}, workspacePath: '/project', favorite: false,
        onToggleFavorite: () => {}, onNavigate: () => {}, notifications: [], unreadCount: 0, onReadNotifications: () => {} }}>
      <p>Child conversation</p>
    </ThreadWorkspaceLayout>);
    expect(host.querySelector('a[href="/workspaces"]')).toBeNull();
    expect(host.querySelector('button[aria-label="Open settings"]')).not.toBeNull();
  });
});

it.each([false, true])('uses the account settings trigger at both widths (mobile=%s)', async mobile => {
  mockViewport(mobile);
  Element.prototype.scrollIntoView = vi.fn();
  const host = render(<ThreadWorkspaceLayout threads={[]} status={null}
    settingsSections={[{ id: 'preferences', label: 'Preferences', content: <p>Account rail preferences</p> }]}
    renderRailSettings={open => <button aria-label="Account rail" onClick={open}>AC</button>}
    workbench={{ threads: [], currentKey: '', activeView: 'chat', terminalEnabled: false, onViewChange: () => {}, onSearch: () => {}, workspacePath: '', favorite: false, onToggleFavorite: () => {}, onNavigate: () => {}, notifications: [], unreadCount: 0, onReadNotifications: () => {} }}><p>Conversation</p></ThreadWorkspaceLayout>);
  const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Account rail"]');
  expect(trigger).not.toBeNull();
  expect(host.querySelector('.matter-rail-bottom [data-icon="settings"]')).toBeNull();
  await act(async () => trigger!.click());
  expect(document.body.querySelector('[data-testid="settings-dialog"]')?.textContent).toContain('Account rail preferences');
});

it.each([false, true])('omits Session settings even when thread content is supplied (mobile=%s)', async mobile => {
  await act(async () => { root?.unmount(); });
  container?.remove();
  mockViewport(mobile);
  await act(async () => { render(<ThreadWorkspaceLayout threads={[]} status={null} settingsDialogOpen
    metaContent={<p>Thread IDs</p>} settingsContent={<p>Thread controls</p>}
    settingsSections={[{ id: 'preferences', label: 'Preferences', content: <p>Saved preferences</p> }]}>
    <p>Conversation</p>
  </ThreadWorkspaceLayout>); });
  const dialog = document.body.querySelector('[data-testid="settings-dialog"]')!;
  expect([...dialog.querySelectorAll('[role="tab"]')].map(tab => tab.textContent)).toEqual(['Preferences']);
  expect(dialog.querySelector('[role="tabpanel"]')?.textContent).toContain('Saved preferences');
  await act(async () => { root?.unmount(); });
  root = null; container?.remove(); container = null;
});

it.each([false, true])('hands New thread to the host window instead of its own dialog (mobile=%s)', mobile => {
  mockViewport(mobile);
  Element.prototype.scrollIntoView = vi.fn();
  const open = vi.fn();
  const host = render(<ThreadWorkspaceLayout threads={[]} status={null} currentWorkspaceId="w1"
    onOpenNewThread={open}
    renderNewThreadDialogContent={() => <p>own dialog</p>}
    workbench={{ threads: [], currentKey: '', activeView: 'chat', terminalEnabled: false, onViewChange: () => {}, onSearch: () => {}, workspacePath: '/project', favorite: false,
      onToggleFavorite: () => {}, onNavigate: () => {}, notifications: [], unreadCount: 0, onReadNotifications: () => {} }}>
    <p>Chat</p>
  </ThreadWorkspaceLayout>);
  const button = host.querySelector<HTMLButtonElement>('button[title="New thread"]')
    ?? document.querySelector<HTMLButtonElement>('button[title="New thread"]');
  expect(button).not.toBeNull();
  act(() => button!.click());
  expect(open).toHaveBeenCalledWith({ workspaceId: 'w1' });
  expect(document.querySelector('[data-testid="create-thread-dialog"]')).toBeNull();
  expect(document.body.textContent).not.toContain('own dialog');
});
