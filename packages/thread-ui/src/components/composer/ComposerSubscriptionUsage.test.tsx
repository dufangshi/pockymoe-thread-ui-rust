// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentSubscriptionUsageDto } from '@pockymoe/shared';

import { setLocale } from '../../i18n';
import {
  ComposerSubscriptionUsage,
  resetLabel,
  selectSubscriptionUsageGroups,
  visibleSubscriptionWindows,
  type SubscriptionUsageModel,
} from './ComposerSubscriptionUsage';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
afterEach(async () => {
  await act(async () => { roots.splice(0).forEach(root => root.unmount()); });
  setLocale('en');
  document.body.innerHTML = '';
});

async function renderUsage(authKind: 'subscription' | 'apiKey', stale = false, resetsAt = '2030-01-01T00:00:00.000Z') {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(
    <ComposerSubscriptionUsage
      usage={{
        provider: 'codex',
        authKind,
        observedAt: new Date().toISOString(),
        stale,
        windows: [
          {
            id: 'primary',
            durationMinutes: 300,
            label: '5h',
            usedPercent: 40,
            resetsAt,
          },
        ],
      }}
    />,
  ); });
  return host;
}

describe('a pace that does not last', () => {
  const window = (usedPercent: number, stale = false) => ({
    provider: 'codex' as const, authKind: 'subscription' as const, stale, observedAt: new Date().toISOString(),
    windows: [{ id: 'primary', durationMinutes: 300, label: '5h', usedPercent, resetsAt: new Date(Date.now() + 150 * 60_000).toISOString() }],
  });
  async function show(usage: AgentSubscriptionUsageDto) {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    roots.push(root);
    await act(async () => { root.render(<ComposerSubscriptionUsage usage={usage} />); });
    return { host, rerender: (next: AgentSubscriptionUsageDto) => act(async () => { root.render(<ComposerSubscriptionUsage usage={next} />); }) };
  }

  it('marks the line, says so to a screen reader and when in the details', async () => {
    const { host } = await show(window(75));
    expect(host.querySelector('[data-pace=short] svg')).not.toBeNull();
    const control = host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!;
    expect(control.getAttribute('aria-label')).toMatch(/runs out around \d\d:\d\d/);
    await act(async () => control.click());
    expect(document.querySelector('.thread-subscription-usage-detail-pace')?.textContent).toMatch(/runs out around .* back at/);
  });

  it('is quiet when it lasts and on a last known reading', async () => {
    const lasting = await show(window(40));
    expect(lasting.host.querySelector('[data-pace]')).toBeNull();
    const old = await show(window(75, true));
    expect(old.host.querySelector('[data-pace]')).toBeNull();
  });

  it('does not blink as the percentage moves around the limit', async () => {
    const { host, rerender } = await show(window(60));
    expect(host.querySelector('[data-pace=short]')).not.toBeNull();
    await rerender(window(51));
    expect(host.querySelector('[data-pace=short]')).not.toBeNull();
    await rerender(window(49));
    expect(host.querySelector('[data-pace]')).toBeNull();
    await rerender(window(51));
    expect(host.querySelector('[data-pace]')).toBeNull();
  });
});

describe('ComposerSubscriptionUsage', () => {
  it('shows the remaining subscription window compactly', async () => {
    const host = await renderUsage('subscription');
    expect(host.textContent).toContain('5h');
    const control = host.querySelector<HTMLButtonElement>('.thread-subscription-usage');
    const track = control?.querySelector<HTMLElement>('[data-subscription-window-track]');
    const fill = track?.firstElementChild as HTMLElement | null;
    expect(host.querySelector('[role=group]')).toBeNull();

    expect(fill?.style.width).toBe('60%');
    expect(fill?.style.backgroundImage).toContain('linear-gradient');
    expect(control?.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      control?.click();
    });

    expect(control?.getAttribute('aria-expanded')).toBe('true');
    const details = host.querySelector<HTMLElement>('[role=group]');
    expect(details?.textContent).toContain('60%');
    expect(control?.contains(details)).toBe(false);
    expect(details?.getAttribute('popover')).toBeNull(); // jsdom fallback
    expect(control?.getAttribute('aria-describedby')).toBe(details?.id);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(host.querySelector('[role=group]')).toBeNull();
    await act(async () => { control?.click(); });
    expect(host.querySelector('[role=group]')).not.toBeNull();
    await act(async () => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(control?.getAttribute('aria-expanded')).toBe('false');
  });

  it('renders nothing for API-key authentication', async () => {
    const host = await renderUsage('apiKey');
    expect(host.textContent).toBe('');
  });

  it('keeps stale windows visible and labels their observation time', async () => {
    const host = await renderUsage('subscription', true);
    const control = host.querySelector<HTMLButtonElement>('.thread-subscription-usage');
    expect(control?.dataset.usageStale).toBe('true');
    expect(control?.getAttribute('aria-label')).toContain('last known');
    await act(async () => { control?.click(); });
    expect(host.querySelector('[role="group"]')?.textContent).toContain('last known · updated');
    expect(host.textContent).toContain('60%');
  });

  it('does not display a stale window after its reset time', async () => {
    const host = await renderUsage('subscription', true, '2020-01-01T00:00:00Z');
    expect(host.textContent).toBe('');
  });
});

describe('reset times', () => {
  const now = Date.parse('2026-10-19T10:00:00Z');
  it('read as time from now: days and hours, or hours and minutes within a day', () => {
    expect(resetLabel('2026-10-21T15:30:00Z', false, now)).toBe('resets in 2d 5h');
    expect(resetLabel('2026-10-19T13:20:00Z', false, now)).toBe('resets in 3h 20m');
    expect(resetLabel('2026-10-19T10:07:00Z', false, now)).toBe('resets in 7m');
    expect(resetLabel('2026-10-21T15:30:00Z', true, now)).toMatch(/^resets /);
    expect(resetLabel(null)).toBe('reset time unavailable');
    expect(resetLabel(null, false, now, 0)).toBe('Not started');
    expect(resetLabel(null, false, now, 25)).toBe('reset time unavailable');
    setLocale('zh-CN');
    expect(resetLabel(null, false, now, 0)).toBe('未开始计时');
    expect(resetLabel(null, false, now, 25)).toBe('重置时间不可用');
  });

  it('switch to the date and back when tapped', async () => {
    const host = await renderUsage('subscription');
    await act(async () => { host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!.click(); });
    const reset = host.querySelector<HTMLButtonElement>('.thread-subscription-usage-detail-reset')!;
    expect(reset.textContent).toMatch(/^resets in \d+d \d+h$/);
    await act(async () => { reset.click(); });
    expect(reset.getAttribute('aria-pressed')).toBe('true');
    expect(reset.textContent).not.toMatch(/resets in/);
    await act(async () => { reset.click(); });
    expect(reset.textContent).toMatch(/^resets in/);
  });
});

function antigravityUsage(reverseOrder = false): AgentSubscriptionUsageDto {
  const geminiGroup = {
    id: 'gemini',
    label: 'Gemini Models',
    models: ['Gemini 4 Neon', 'Orchestrator (Neon)', 'Gemini 3.8 Flash'],
  };
  const thirdPartyGroup = {
    id: '3p',
    label: 'Claude and GPT models',
    models: ['Claude Opus 5.5', 'Claude Sonnet 5.5', 'GPT-OSS 120B'],
  };
  const geminiWindows = [
    { id: 'gemini-5h', durationMinutes: 300, label: '5h', usedPercent: 1.2, resetsAt: '2030-01-01T05:00:00Z', group: 'gemini', groupLabel: 'Gemini Models' },
    { id: 'gemini-weekly', durationMinutes: 10080, label: '7d', usedPercent: 0.3, resetsAt: '2030-01-07T00:00:00Z', group: 'gemini', groupLabel: 'Gemini Models' },
  ];
  const thirdPartyWindows = [
    { id: '3p-5h', durationMinutes: 300, label: '5h', usedPercent: 0, resetsAt: null, group: '3p', groupLabel: 'Claude and GPT models' },
    { id: '3p-weekly', durationMinutes: 10080, label: '7d', usedPercent: 0, resetsAt: null, group: '3p', groupLabel: 'Claude and GPT models' },
  ];
  return {
    provider: 'antigravity',
    authKind: 'subscription',
    observedAt: new Date().toISOString(),
    stale: false,
    groups: reverseOrder ? [thirdPartyGroup, geminiGroup] : [geminiGroup, thirdPartyGroup],
    windows: reverseOrder ? [...thirdPartyWindows, ...geminiWindows] : [...geminiWindows, ...thirdPartyWindows],
  };
}

async function renderGroupedUsage(usage: AgentSubscriptionUsageDto, model?: SubscriptionUsageModel | null) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(<ComposerSubscriptionUsage usage={usage} model={model} />);
  });
  return host;
}

describe('grouped subscription usage', () => {
  it('selects the active group by display name, effort-stripped name, id prefix, then first group', () => {
    const usage = antigravityUsage();
    expect(selectSubscriptionUsageGroups(usage, { id: 'claude-opus-5-5', displayName: 'claude opus 5.5' })?.map(g => [g.id, g.active])).toEqual([
      ['3p', true],
      ['gemini', false],
    ]);
    expect(visibleSubscriptionWindows(usage, { id: 'gpt-oss-120b-medium', displayName: 'GPT-OSS 120B (Medium)' }).map(w => w.id)).toEqual([
      '3p-5h',
      '3p-weekly',
    ]);
    expect(selectSubscriptionUsageGroups(usage, { id: 'gemini-pro-orchestrator-neon', displayName: 'Orchestrator (Neon)' })?.[0]?.id).toBe('gemini');

    // Model ID prefix fallback works even when Gemini is not the first group.
    const reversed = antigravityUsage(true);
    expect(selectSubscriptionUsageGroups(reversed, { id: 'gemini-9-experimental' })?.[0]?.id).toBe('gemini');
    expect(selectSubscriptionUsageGroups(reversed, { id: 'custom-orchestrator-v2' })?.[0]?.id).toBe('gemini');
    expect(selectSubscriptionUsageGroups(reversed, { id: 'unknown-model' })?.[0]?.id).toBe('3p');
    expect(selectSubscriptionUsageGroups(reversed, null)?.[0]?.id).toBe('3p');

    // Ungrouped usage returns null from selectSubscriptionUsageGroups.
    expect(selectSubscriptionUsageGroups({
      provider: 'codex',
      authKind: 'subscription',
      observedAt: new Date().toISOString(),
      stale: false,
      windows: [{ id: 'primary', durationMinutes: 300, label: '5h', usedPercent: 20, resetsAt: '2030-01-01T00:00:00Z' }],
    })).toBeNull();
  });

  it('shows the active group in the badge and orders groups in the details popup', async () => {
    const host = await renderGroupedUsage(antigravityUsage(), { id: 'gemini-4-neon', displayName: 'Gemini 4 Neon' });
    const control = host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!;
    expect(control.querySelectorAll('.thread-subscription-usage-window')).toHaveLength(2);
    expect(control.getAttribute('aria-label')).toContain('Antigravity · Gemini Models');
    expect(control.getAttribute('aria-label')).toContain('99%');

    await act(async () => { control.click(); });
    const sections = Array.from(host.querySelectorAll<HTMLElement>('.thread-subscription-usage-detail-group'));
    expect(sections).toHaveLength(2);
    expect(sections[0]!.dataset.usageGroupActive).toBe('true');
    expect(sections[0]!.querySelector('.thread-subscription-usage-detail-group-heading')?.textContent).toBe('Gemini Models');
    expect(sections[0]!.textContent).toContain('99% remaining');

    expect(sections[1]!.dataset.usageGroupActive).toBe('false');
    expect(sections[1]!.querySelector('.thread-subscription-usage-detail-group-heading')?.textContent).toBe('Claude and GPT models');
    expect(sections[1]!.textContent).toContain('100% remaining');
    expect(sections[1]!.textContent).toContain('Not started');
    expect(sections[1]!.querySelector('button.thread-subscription-usage-detail-reset')).toBeNull();
  });

  it('switches badge group when a third-party model is active and shows localized labels', async () => {
    setLocale('zh-CN');
    const host = await renderGroupedUsage(antigravityUsage(), { id: 'claude-opus-5-5', displayName: 'Claude Opus 5.5' });
    const control = host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!;
    expect(control.getAttribute('aria-label')).toContain('Antigravity · Claude and GPT models');
    expect(control.getAttribute('aria-label')).toContain('未开始计时');

    await act(async () => { control.click(); });
    const sections = Array.from(host.querySelectorAll<HTMLElement>('.thread-subscription-usage-detail-group'));
    expect(sections[0]!.querySelector('.thread-subscription-usage-detail-group-heading')?.textContent).toBe('Claude and GPT models');
    expect(sections[0]!.dataset.usageGroupActive).toBe('true');
    expect(sections[1]!.querySelector('.thread-subscription-usage-detail-group-heading')?.textContent).toBe('Gemini Models');
    expect(sections[1]!.dataset.usageGroupActive).toBe('false');
  });

  it('keeps ungrouped popups flat without group headings', async () => {
    const host = await renderUsage('subscription');
    await act(async () => { host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!.click(); });
    expect(host.querySelectorAll('.thread-subscription-usage-detail-group')).toHaveLength(0);
    expect(host.querySelectorAll('.thread-subscription-usage-detail-window')).toHaveLength(1);
  });

  it('keeps reset time unavailable wording for used windows without a reset timestamp', async () => {
    const host = await renderUsage('subscription', false, null as unknown as string);
    await act(async () => { host.querySelector<HTMLButtonElement>('.thread-subscription-usage')!.click(); });
    expect(host.querySelector('.thread-subscription-usage-detail-reset')?.textContent).toBe('reset time unavailable');
  });
});
