/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExportThreadTranscriptInput } from '@pockymoe/shared';
import { ThreadActionsDialog } from './ExportTranscriptDialog';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const turnsState = {
  status: 'ready' as const,
  error: null,
  data: {
    totalTurnCount: 3,
    turns: [
      {
        turnId: 'turn-3',
        turnNumber: 3,
        startedAt: '2026-06-18T12:00:00.000Z',
        status: 'completed' as const,
        userPromptPreview: 'Third prompt',
      },
      {
        turnId: 'turn-2',
        turnNumber: 2,
        startedAt: '2026-06-18T11:00:00.000Z',
        status: 'completed' as const,
        userPromptPreview: 'Second prompt',
      },
      {
        turnId: 'turn-1',
        turnNumber: 1,
        startedAt: '2026-06-18T10:00:00.000Z',
        status: 'failed' as const,
        userPromptPreview: 'First prompt',
      },
    ],
  },
};

function render(node: ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(node);
  });
}

function renderDialog(
  overrides: Partial<Parameters<typeof ThreadActionsDialog>[0]> = {},
) {
  const props = {
    open: true,
    busy: false,
    turnsState,
    onCancel: vi.fn(),
    onLoadTurns: vi.fn(),
    onExport: vi.fn(),
    ...overrides,
  } satisfies Parameters<typeof ThreadActionsDialog>[0];
  render(<ThreadActionsDialog {...props} />);
  return props;
}

function text(value: string) {
  return document.body.textContent?.includes(value) ?? false;
}

function click(element: Element | null) {
  expect(element).toBeTruthy();
  act(() => {
    element!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function changeSelect(select: HTMLButtonElement, value: string) {
  click(select);
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.dataset.value === value);
  expect(option).toBeTruthy(); click(option!);
}

function changeInput(input: HTMLInputElement, value: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function exportButton(label: string) {
  return [...document.body.querySelectorAll('button')]
    .find((button) => button.textContent === label) ?? null;
}

function checkedInput(labelText: string) {
  const labels = [...document.body.querySelectorAll('label')];
  const label = labels.find((entry) => entry.textContent?.includes(labelText));
  expect(label).toBeTruthy();
  return label!.querySelector('input') as HTMLInputElement;
}

describe('ThreadActionsDialog', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 20, y: 30, left: 20, top: 30, right: 220, bottom: 62, width: 200, height: 32, toJSON() {} });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    root = null;
    container?.remove();
    container = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  });

  it('renders compact export controls without the old latest-10 explanation', () => {
    const props = renderDialog();

    expect(document.body.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(
      'Thread actions',
    );
    expect(text('PDF')).toBe(false);
    expect(text('HTML')).toBe(true);
    expect(text('Share')).toBe(true);
    expect(text('Turns')).toBe(true);
    expect(text('Exports the latest 10 turns in chronological order.')).toBe(false);
    expect(props.onLoadTurns).toHaveBeenCalledTimes(1);
  });

  it('exports the chosen HTML latest-turn count', () => {
    const onExport = vi.fn();
    renderDialog({ onExport });

    click(exportButton('HTML'));
    changeSelect(document.body.querySelector<HTMLButtonElement>('[role=combobox]')!, 'latest-3');
    click(exportButton('Export HTML'));

    expect(onExport).toHaveBeenCalledWith({
      format: 'html',
      mode: 'latest',
      limit: 3,
      profile: 'review',
      options: {
        includeTokenAndPrice: true,
      },
    } satisfies ExportThreadTranscriptInput);
  });

  it.each([
    ['latest-10', 10, '3 turns selected.'],
    ['latest-20', 20, '3 turns selected.'],
  ] as const)('exports %s as a latest-turn selection', (mode, limit, selectedLabel) => {
    const onExport = vi.fn();
    renderDialog({ onExport });

    changeSelect(document.body.querySelector<HTMLButtonElement>('[role=combobox]')!, mode);
    expect(text(selectedLabel)).toBe(true);
    click(exportButton('Export HTML'));

    expect(onExport).toHaveBeenCalledWith({
      format: 'html',
      mode: 'latest',
      limit,
      profile: 'review',
      options: {
        includeTokenAndPrice: true,
      },
    } satisfies ExportThreadTranscriptInput);
  });

  it('exports all loaded turns as an explicit selection', () => {
    const onExport = vi.fn();
    renderDialog({ onExport });

    changeSelect(document.body.querySelector<HTMLButtonElement>('[role=combobox]')!, 'all-loaded');
    expect(text('3 turns selected.')).toBe(true);
    click(exportButton('Export HTML'));

    expect(onExport).toHaveBeenCalledWith({
      format: 'html',
      mode: 'selected',
      turnIds: ['turn-3', 'turn-2', 'turn-1'],
      profile: 'review',
      options: {
        includeTokenAndPrice: true,
      },
    } satisfies ExportThreadTranscriptInput);
  });

  it('exports a custom turn selection', () => {
    const onExport = vi.fn();
    renderDialog({ onExport });
    // The option itself is named and carries the mode (an i18n pass once replaced it with its label).
    click(document.body.querySelector('[role=combobox]'));
    const custom = [...document.body.querySelectorAll<HTMLElement>('[role=option]')].find(option => option.dataset.value === 'custom');
    expect(custom?.textContent).toBe('Custom'); click(custom!);
    click(exportButton('Clear'));
    click(checkedInput('Second prompt'));
    click(exportButton('Export HTML'));

    expect(onExport).toHaveBeenCalledWith({
      format: 'html',
      mode: 'selected',
      turnIds: ['turn-2'],
      profile: 'review',
      options: {
        includeTokenAndPrice: true,
      },
    } satisfies ExportThreadTranscriptInput);
  });

  it('creates and revokes relay shares from share mode', async () => {
    const onCreateShare = vi.fn();
    const onRevokeShare = vi.fn();
    renderDialog({
      initialMode: 'share',
      shareAvailable: true,
      shareState: {
        status: 'ready',
        error: null,
        shares: [
          {
            id: 'share-1',
            targetUsername: 'alice',
            label: 'Review',
            threadAccess: 'read',
            workspaceAccess: 'read',
            createdAt: '2026-06-18T00:00:00.000Z',
          },
        ],
      },
      onCreateShare,
      onRevokeShare,
      deviceShareAvailable: true,
    });

    expect(text('Share this thread')).toBe(true);
    // Without a workspace option, the choice is this thread or the whole device.
    expect(text('This workspace')).toBe(false);
    click(checkedInput('Whole device'));
    expect(exportButton('Whole device')).toBeNull();
    expect(checkedInput('Can create new threads').checked).toBe(false);

    const relayIdentifier = [...document.body.querySelectorAll('input')]
      .find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement;
    changeInput(relayIdentifier, 'bob@example.test');
    click(checkedInput('Collaborator'));
    click(checkedInput('Read and edit'));
    const label = [...document.body.querySelectorAll('input')]
      .find((input) => input.getAttribute('placeholder') === 'optional') as HTMLInputElement;
    changeInput(label, 'Pairing');
    await act(async () => { click(exportButton('Share device')); });

    expect(onCreateShare).toHaveBeenCalledWith({
      scope: 'device',
      targetIdentifier: 'bob@example.test',
      threadAccess: 'control',
      workspaceAccess: 'write',
      label: 'Pairing',
      canCreateThreads: false,
    });
    expect(text('alice')).toBe(true);
    expect(text('Review')).toBe(true);

    click(exportButton('Revoke'));
    expect(onRevokeShare).toHaveBeenCalledWith('share-1');
  });

  it('shares this workspace between the thread and the whole device', async () => {
    const onCreateShare = vi.fn();
    renderDialog({
      initialMode: 'share',
      shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare,
      deviceShareAvailable: true,
      workspaceShareAvailable: true,
      workspaceLabel: 'docs-site',
    });
    const scopes = [...document.body.querySelectorAll<HTMLInputElement>('input[name="thread-share-scope"]')]
      .map((input) => input.closest('label')?.querySelector('strong')?.textContent);
    expect(scopes).toEqual(['This thread', 'This workspace', 'Whole device']);
    // New threads are a choice only for the workspace and the whole device.
    expect(text('Can create new threads')).toBe(false);
    click(checkedInput('This workspace'));
    expect(text('Every thread in docs-site, with the permissions below.')).toBe(true);
    expect(text('Only in this workspace.')).toBe(true);
    expect(text('People you share with never get a terminal.')).toBe(true);
    click(checkedInput('Can create new threads'));
    changeInput(
      [...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement,
      'carol',
    );
    click(checkedInput('Collaborator'));
    // "No access" sends the literal value whatever the language.
    click(checkedInput('Read files'));
    click(checkedInput('No access'));
    await act(async () => { click(exportButton('Share workspace')); });
    expect(onCreateShare).toHaveBeenCalledWith({
      scope: 'workspace',
      targetIdentifier: 'carol',
      threadAccess: 'control',
      workspaceAccess: 'none',
      label: null,
      canCreateThreads: true,
    });
    click(checkedInput('This thread'));
    expect(text('Can create new threads')).toBe(false);
  });

  it('offers their own sign-ins only for control with new threads, and sends it only when offered', async () => {
    const onCreateShare = vi.fn();
    renderDialog({
      initialMode: 'share',
      shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare,
      deviceShareAvailable: true,
      ownProfileOffer: { available: true },
    });
    const ownProfile = () => document.body.querySelector('[data-testid="share-own-profile"] input') as HTMLInputElement | null;
    expect(ownProfile()).toBeNull();
    click(checkedInput('Whole device'));
    expect(ownProfile()).toBeNull();
    click(checkedInput('Can create new threads'));
    expect(ownProfile()).toBeNull();
    click(checkedInput('Collaborator'));
    expect(ownProfile()).not.toBeNull();
    expect(text('give this only to someone you would trust with your own sign-ins')).toBe(true);
    changeInput(
      [...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement,
      'bob',
    );
    click(ownProfile());
    await act(async () => { click(exportButton('Share device')); });
    expect(onCreateShare).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'device', threadAccess: 'control', canCreateThreads: true, ownProfile: true }));
    // Narrowed to read: the option goes, and the share says so.
    click(checkedInput('View only'));
    expect(ownProfile()).toBeNull();
    changeInput(
      [...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement,
      'bob',
    );
    await act(async () => { click(exportButton('Share device')); });
    expect(onCreateShare).toHaveBeenLastCalledWith(expect.objectContaining({ threadAccess: 'read', ownProfile: false }));
  });

  it('forgets a ticked own-sign-ins after sharing and when opened again, and never gives it once the device cannot', async () => {
    const onCreateShare = vi.fn();
    const props = renderDialog({
      initialMode: 'share', shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare, workspaceOnly: true, workspaceLabel: 'docs-site',
      ownProfileOffer: { available: true },
    });
    const box = () => document.body.querySelector('[data-testid="share-own-profile"] input') as HTMLInputElement;
    const invite = () => changeInput([...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement, 'bob');
    click(checkedInput('Can create new threads'));
    click(checkedInput('Collaborator'));
    click(box());
    invite();
    await act(async () => { click(exportButton('Share workspace')); });
    expect(onCreateShare).toHaveBeenLastCalledWith(expect.objectContaining({ ownProfile: true }));
    // After a successful share the next one starts unticked.
    expect(box().checked).toBe(false);
    click(box());
    // The check now fails (offline, an older Supervisor): a ticked box is not sent as a grant, and it can still be unticked.
    act(() => { root?.render(<ThreadActionsDialog {...props} ownProfileOffer={{ available: false, reason: 'Offline.' }} />); });
    expect(box().disabled).toBe(false);
    invite();
    await act(async () => { click(exportButton('Share workspace')); });
    expect(onCreateShare).toHaveBeenLastCalledWith(expect.objectContaining({ ownProfile: false }));
    // Closed and opened again: unticked.
    act(() => { root?.render(<ThreadActionsDialog {...props} open={false} />); });
    act(() => { root?.render(<ThreadActionsDialog {...props} open ownProfileOffer={{ available: true }} />); });
    click(checkedInput('Can create new threads'));
    click(checkedInput('Collaborator'));
    expect(box().checked).toBe(false);
  });

  it('lets the owner untick an existing grant\'s own sign-ins even when the device check failed', async () => {
    const onUpdateShare = vi.fn();
    renderDialog({
      initialMode: 'share', shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [{ id: 'grant:g', scope: 'workspace', workspaceLabel: 'docs-site', targetUsername: 'bob', label: null, threadAccess: 'control', workspaceAccess: 'read', canCreateThreads: true, ownProfile: true }] },
      onUpdateShare, workspaceOnly: true, workspaceLabel: 'docs-site',
      ownProfileOffer: { available: false, reason: 'Offline.' },
    });
    click([...document.body.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.startsWith('Edit permissions for bob')) ?? null);
    const box = document.body.querySelector('[data-testid="share-own-profile"] input') as HTMLInputElement;
    expect([box.checked, box.disabled]).toEqual([true, false]);
    click(box);
    expect(box.disabled).toBe(true);
    await act(async () => { click(exportButton('Save permissions') ?? exportButton('Update') ?? document.querySelector('form#thread-actions-share-form button[type="submit"]')); });
    expect(onUpdateShare).toHaveBeenCalledWith('grant:g', expect.objectContaining({ ownProfile: false }));
  });

  it('greys their own sign-ins with the reason, and sends no field when not offered', async () => {
    const onCreateShare = vi.fn();
    renderDialog({
      initialMode: 'share', shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare, workspaceOnly: true, workspaceLabel: 'docs-site',
      ownProfileOffer: { available: false, reason: 'Update the device to offer this.' },
    });
    click(checkedInput('Can create new threads'));
    click(checkedInput('Collaborator'));
    const box = document.body.querySelector('[data-testid="share-own-profile"] input') as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(document.body.querySelector('[data-testid="share-own-profile"] .error-mark')).not.toBeNull();
    act(() => { root?.unmount(); }); root = null; document.body.innerHTML = '';
    renderDialog({
      initialMode: 'share', shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare, workspaceOnly: true, workspaceLabel: 'docs-site',
    });
    click(checkedInput('Can create new threads'));
    click(checkedInput('Collaborator'));
    expect(document.body.querySelector('[data-testid="share-own-profile"]')).toBeNull();
    changeInput(
      [...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement,
      'dave',
    );
    await act(async () => { click(exportButton('Share workspace')); });
    expect('ownProfile' in onCreateShare.mock.calls.at(-1)![0]).toBe(false);
  });

  it('shares only the workspace when opened from a workspace menu', async () => {
    const onCreateShare = vi.fn();
    renderDialog({
      appearance: 'matter',
      initialMode: 'share',
      shareAvailable: true,
      shareState: { status: 'ready', error: null, shares: [] },
      onCreateShare,
      deviceShareAvailable: true,
      workspaceOnly: true,
      workspaceLabel: 'docs-site',
    });
    const scopes = [...document.body.querySelectorAll<HTMLInputElement>('input[name="thread-share-scope"]')]
      .map((input) => input.closest('label')?.querySelector('strong')?.textContent);
    expect(scopes).toEqual(['This workspace']);
    expect(text('Choose who can view or collaborate on the threads in this workspace.')).toBe(true);
    expect(text('No active shares for this workspace.')).toBe(true);
    expect(text('Can create new threads')).toBe(true);
    changeInput(
      [...document.body.querySelectorAll('input')].find((input) => input.getAttribute('placeholder') === 'username or email') as HTMLInputElement,
      'dave',
    );
    await act(async () => { click(exportButton('Share workspace')); });
    expect(onCreateShare).toHaveBeenCalledWith(expect.objectContaining({ scope: 'workspace', targetIdentifier: 'dave', canCreateThreads: false }));
  });

  it('edits a workspace share without changing its scope', async () => {
    const onUpdateShare = vi.fn();
    renderDialog({
      initialMode: 'share',
      shareAvailable: true,
      shareState: {
        status: 'ready',
        error: null,
        shares: [{
          id: 'grant:g-1',
          scope: 'workspace',
          workspaceLabel: 'docs-site',
          targetUsername: 'carol',
          label: null,
          threadAccess: 'control',
          workspaceAccess: 'read',
          canCreateThreads: true,
        }],
      },
      onUpdateShare,
      deviceShareAvailable: true,
      workspaceShareAvailable: true,
    });
    expect(text('Workspace docs-site · ')).toBe(true);
    click(document.body.querySelector('[aria-label="Edit permissions for carol"]'));
    expect(checkedInput('This workspace').checked).toBe(true);
    expect(checkedInput('This workspace').disabled).toBe(true);
    expect(checkedInput('Can create new threads').checked).toBe(true);
    click(checkedInput('Can create new threads'));
    await act(async () => { click(exportButton('Save permissions')); });
    expect(onUpdateShare).toHaveBeenCalledWith('grant:g-1', expect.objectContaining({
      scope: 'workspace',
      workspaceAccess: 'read',
      canCreateThreads: false,
    }));
  });

  it('shows a custom unavailable message when sharing is not allowed', () => {
    renderDialog({
      initialMode: 'share',
      shareAvailable: false,
      shareUnavailableMessage: 'Only the owner can share this session.',
    });

    // The reason sits behind the mark after the greyed Share button.
    expect(text('Only the owner can share this session.')).toBe(false);
    click(document.body.querySelector('button[aria-label="Why it is unavailable"]'));
    expect(text('Only the owner can share this session.')).toBe(true);
    expect(text('Relay sharing will be enabled after the relay permission model is connected.')).toBe(false);
  });

  it('uses a mobile bottom-sheet shell for narrow screens', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    renderDialog();

    const rootElement = document.body.querySelector('.thread-export-dialog-root');
    const panel = document.body.querySelector('.thread-export-dialog-panel');
    const footer = document.body.querySelector('.thread-export-dialog-footer');
    expect(rootElement?.className).toContain('items-end');
    expect(panel?.className).toContain('rounded-t-');
    expect(panel?.className).toContain('max-h-[min(48rem,calc(100vh-1rem))]');
    expect(footer?.textContent).toContain('3 turns selected.');
    expect(exportButton('Export HTML')).toBeTruthy();
  });
});
