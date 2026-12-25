/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { PluginProvider } from '../PluginProvider';
import { PlaneSettings } from './PlaneSettings';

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

const THREAD = '11111111-2222-3333-4444-555555555555';
const statusOutput = (migration: Record<string, unknown> = {}) => ({
  enabled: true, source: 'api', connection: null, connectionMissing: false, activity: { state: 'polling' },
  feed: { status: 'ok', error: null, lastPollAt: '2026-11-29T18:00:00Z', lastPollOk: '2026-11-29T18:00:00Z', cursor: 3, head: 3, lastEventId: 3, lastEventAt: '2026-11-29T18:00:00Z' },
  sourceStatus: { kind: 'api', requestsPerMinute: 30, intervalSeconds: 30, requestsLastCycle: 2, projectErrors: [{ project: 'p2', error: 'Plane refused access (403)' }] },
  pending: 0,
  rules: [{ name: 'bugs', enabled: true, thread: THREAD, mode: 'inbox', once: false, matched: 4, delivered: 3, failedAttempts: 1, gaveUp: 0, onceSkipped: 1, lastError: null, lastDeliveredAt: null, retrying: 0 }],
  invalidRules: [], warnings: [], errors: [],
  migration: { pluginId: 'matterlab.plane-issues', installed: false, enabled: false, dataFound: false, importedAt: null, ...migration },
});
const settings = {
  source: 'api', connectionId: '', workspace: 'acme', projects: [], apiPollSeconds: 30, apiRequestsPerMinute: 30, pollWaitSeconds: 45, maxAttempts: 5,
  rules: [{ name: 'bugs', enabled: true, events: ['created'], match: {}, deliver: { thread: THREAD, mode: 'inbox', kind: 'status' } }],
};

async function show(run: ReturnType<typeof vi.fn>) {
  const load = vi.fn().mockResolvedValue({ revision: 4, values: settings });
  const save = vi.fn().mockImplementation(async (s: { revision: number; values: Record<string, unknown> }) => ({ revision: s.revision + 1, values: s.values }));
  await act(async () => root.render(
    <PluginProvider adapter={{ fetchPlugins: () => [], runPluginAction: run }} builtinPlugins={[]}>
      <PlaneSettings pluginId="pockymoe.plane" load={load} save={save} />
    </PluginProvider>,
  ));
  await act(async () => {});
  return { load, save };
}
const button = (name: string) => [...document.querySelectorAll('button')].find(b => b.textContent === name) as HTMLButtonElement | undefined;
const labelled = (text: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === text)!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const runner = (outputs: Record<string, unknown>) => vi.fn(async (_id: string, action: string) => ({ output: outputs[action] }));

it('shows the status with per-rule counts and the request budget', async () => {
  await show(runner({ status: statusOutput() }));
  expect(container.textContent).toContain('Watching for changes');
  expect(container.textContent).toContain('4 matched · 3 delivered · 0 given up · 1 skipped (once)');
  expect(container.textContent).toContain('Requests in the last poll: 2 · 30 a minute · every 30 s');
  expect(container.textContent).toContain('1 not readable with this key');
});

it('validates a new rule before it joins the list, then saves the list', async () => {
  const { save } = await show(runner({ status: statusOutput() }));
  await act(async () => button('Add')!.click());
  await type(labelled('Name'), 'agent label');
  await act(async () => button('Done')!.click());
  // No thread yet: the rule is not taken and the problem is named.
  expect(container.textContent).toContain('Enter a thread ID or name.');
  await type(labelled('Thread'), THREAD);
  await type(container.querySelector('textarea')!, 'Fix {title}');
  await act(async () => button('Done')!.click());
  expect(container.textContent).toContain('{title} is text written by issue authors');
  await type(container.querySelector('textarea')!, 'Investigate {identifier} ({url}).');
  await act(async () => button('Done')!.click());
  expect(container.textContent).toContain('agent label');
  expect(container.textContent).toContain('Unsaved changes');
  await act(async () => button('Save')!.click());
  const body = save.mock.calls[0]![0] as { revision: number; values: { rules: Array<Record<string, unknown>> } };
  expect(body.revision).toBe(4);
  expect(body.values.rules.map(r => r.name)).toEqual(['bugs', 'agent label']);
  expect(body.values.rules[1]!.deliver).toEqual({ thread: THREAD, mode: 'inbox', kind: 'status', body: 'Investigate {identifier} ({url}).' });
  expect(container.textContent).toContain('Saved');
});

it('offers GitHub as an origin and keeps an origin it does not know', async () => {
  settings.rules[0]!.match = { origins: ['jira'] };
  try {
    const { save } = await show(runner({ status: statusOutput() }));
    await act(async () => button('Edit')!.click());
    const origin = (text: string) => [...container.querySelectorAll('label')].find(l => l.textContent === text)?.querySelector('input') as HTMLInputElement;
    expect(origin('jira').checked).toBe(true);
    expect(origin('Plane').checked).toBe(false);
    await act(async () => origin('GitHub pull requests (through the bridge)').click());
    await act(async () => button('Done')!.click());
    await act(async () => button('Save')!.click());
    const body = save.mock.calls[0]![0] as { values: { rules: Array<{ match: unknown }> } };
    expect(body.values.rules[0]!.match).toEqual({ origins: ['jira', 'github'] });
  } finally {
    settings.rules[0]!.match = {};
  }
});

it('keeps the revision 4 triggers of a saved Slack rule visible so they can be unticked', async () => {
  const saved = settings.rules[0]!;
  settings.rules[0] = { ...saved, events: ['slack.report'], match: { triggers: ['bug_tag', 'mention', 'later'] } } as typeof saved;
  try {
    const { save } = await show(runner({ status: statusOutput() }));
    await act(async () => button('Edit')!.click());
    const boxes = [...container.querySelectorAll('fieldset')].find(f => f.querySelector('legend')?.textContent === 'Report type')!;
    const labels = [...boxes.querySelectorAll('label')];
    expect(labels.map(l => l.textContent)).toEqual(['Bug', 'Feature', 'Follow-up', '[bug] in the message (older bridge)', 'a mention of the bot (older bridge)', 'later']);
    expect(labels.map(l => l.querySelector('input')!.checked)).toEqual([false, false, false, true, true, true]);
    await act(async () => labels[3]!.querySelector('input')!.click());
    await act(async () => labels[0]!.querySelector('input')!.click());
    await act(async () => button('Done')!.click());
    await act(async () => button('Save')!.click());
    const body = save.mock.calls[0]![0] as { values: { rules: Array<{ match: unknown }> } };
    expect(body.values.rules[0]!.match).toEqual({ triggers: ['mention', 'later', 'bug'] });
  } finally {
    settings.rules[0] = saved;
  }
});

it('tries the unsaved rules on the device and shows the exact message', async () => {
  const run = runner({
    status: statusOutput(),
    test: {
      source: 'api', event: { id: null, key: 'plane-api:activity:a1', type: 'work_item.created', identifier: 'PROJ-12' }, invalidRules: [],
      results: [{ rule: 'bugs', enabled: true, matched: true, reason: 'matched', wouldSend: true, skipReason: null,
        send: { thread: THREAD, kind: 'status', delivery: 'inbox', requestId: 'plane-issues-x', subject: 'Plane PROJ-12: Crash', text: '[Plane issue-push, rule "bugs"] …' } }],
    },
  });
  await show(run);
  await type(labelled('Work item or Slack ref'), 'PROJ-12');
  await act(async () => button('Try')!.click());
  expect(run).toHaveBeenCalledWith('pockymoe.plane', 'test', { identifier: 'PROJ-12', rules: [settings.rules[0]] });
  expect(container.textContent).toContain('matches; would send to the Inbox');
  expect(container.textContent).toContain('Plane PROJ-12: Crash');
  expect(container.querySelector('pre')?.textContent).toContain('[Plane issue-push, rule "bugs"]');
});

it('offers the import from the external plugin and asks first', async () => {
  const run = runner({ status: statusOutput({ installed: true, enabled: true }), import: { rules: 2, skippedRules: [{ name: 'broken', index: 2 }], legacyDisabled: true } });
  await show(run);
  expect(container.textContent).toContain('is running on this device');
  await act(async () => button('Import from the Plane issue push plugin')!.click());
  const dialog = document.querySelector('[role="alertdialog"], [role="dialog"]');
  expect(dialog?.textContent).toContain('Import from the Plane issue push plugin?');
  await act(async () => ([...document.querySelectorAll('button')].filter(b => b.textContent === 'Import').pop() as HTMLButtonElement).click());
  await act(async () => {});
  expect(run).toHaveBeenCalledWith('pockymoe.plane', 'import', {});
  expect(container.textContent).toContain('Imported 2 rules. The old plugin is off and this one is on.');
  expect(container.textContent).toContain('Not imported (invalid): broken.');
});

it('shows the agent query switch and the index status, and saves the switch', async () => {
  const status = {
    ...statusOutput(),
    index: { items: 75, ready: true, lastSyncAt: '2026-11-29T18:00:00Z', lastReconcileAt: '2026-11-29T17:45:00Z', me: { name: 'aiwei', email: 'a@example.com' }, errors: [], agentQuery: false, available: true },
  };
  const { save } = await show(runner({ status }));
  expect(container.textContent).toContain('Work-item index');
  expect(container.textContent).toContain('75 items · synced');
  expect(container.textContent).toContain('aiwei <a@example.com>');
  const box = labelled('Let agents on this device query Plane');
  expect(box.checked).toBe(false);
  expect(box.disabled).toBe(false);
  await act(async () => box.click());
  await act(async () => button('Save')!.click());
  const body = save.mock.calls[0]![0] as { values: Record<string, unknown> };
  expect(body.values.agentQuery).toBe(true);
  expect(body.values.indexReconcileMinutes).toBe(30);
});

it('leaves the query settings out for a device that does not have them', async () => {
  const { save } = await show(runner({ status: statusOutput() }));
  expect(container.textContent).not.toContain('Agent queries');
  await act(async () => button('Add')!.click());
  await type(labelled('Name'), 'more');
  await type(labelled('Thread'), THREAD);
  await act(async () => button('Done')!.click());
  await act(async () => button('Save')!.click());
  const body = save.mock.calls[0]![0] as { values: Record<string, unknown> };
  expect('agentQuery' in body.values).toBe(false);
  expect('indexReconcileMinutes' in body.values).toBe(false);
});

it('turns the agent query switch off for the bridge source and says why', async () => {
  const status = { ...statusOutput(), source: 'bridge', index: { items: 0, ready: false, agentQuery: false, available: false } };
  await show(runner({ status }));
  await act(async () => ([...container.querySelectorAll('[role="radio"]')].find(r => r.textContent === 'Bridge feed') as HTMLButtonElement).click());
  const box = labelled('Let agents on this device query Plane');
  expect(box.disabled).toBe(true);
  const why = box.closest('.plane-inline')!.querySelector('button')!;
  await act(async () => why.click());
  expect(document.body.textContent).toContain('Queries need the Plane API source');
  expect(container.textContent).not.toContain('Check for deleted work items');
  expect(container.textContent).not.toContain('Work-item index');
});

it('makes a Slack report rule with only the Slack conditions', async () => {
  const { save } = await show(runner({ status: statusOutput() }));
  await act(async () => button('Add')!.click());
  await type(labelled('Name'), 'slack bugs');
  await act(async () => ([...container.querySelectorAll('[role="radio"]')].find(r => r.textContent === 'Slack reports') as HTMLButtonElement).click());
  // Work item conditions are gone; the Slack ones are offered.
  expect(container.textContent).not.toContain('Projects (identifiers)');
  expect(container.textContent).toContain('{ref}');
  await type(labelled('Channels'), 'bugs, C0123ABCD');
  const boxes = [...container.querySelectorAll('fieldset')].find(f => f.querySelector('legend')?.textContent === 'Report type')!;
  expect([...boxes.querySelectorAll('label')].map(l => l.textContent)).toEqual(['Bug', 'Feature', 'Follow-up']);
  for (const name of ['Bug', 'Follow-up']) {
    const trigger = [...boxes.querySelectorAll('label')].find(l => l.textContent === name)!.querySelector('input')!;
    await act(async () => trigger.click());
  }
  await type(labelled('Thread'), THREAD);
  await act(async () => button('Done')!.click());
  expect(container.textContent).toContain('Slack report → Inbox');
  await act(async () => button('Save')!.click());
  const body = save.mock.calls[0]![0] as { values: { rules: Array<Record<string, unknown>> } };
  expect(body.values.rules[1]).toEqual({
    name: 'slack bugs', enabled: true, events: ['slack.report'],
    match: { slackChannels: ['bugs', 'C0123ABCD'], triggers: ['bug', 'followup'] },
    deliver: { thread: THREAD, mode: 'inbox', kind: 'status' },
  });
});

it('saves the agent write switch and, with the bridge, its Plane API connection', async () => {
  const status = { ...statusOutput(), source: 'bridge', writes: { agentCreate: false, available: false, error: 'needs a Plane API connection' } };
  const renderPicker = vi.fn((p: { protocols: string[] }) => <span data-picker={p.protocols.join(',')} />);
  const load = vi.fn().mockResolvedValue({ revision: 4, values: { ...settings, source: 'bridge' } });
  const save = vi.fn().mockImplementation(async (s: { revision: number; values: Record<string, unknown> }) => ({ revision: s.revision + 1, values: s.values }));
  await act(async () => root.render(
    <PluginProvider adapter={{ fetchPlugins: () => [], runPluginAction: runner({ status }) }} builtinPlugins={[]}>
      <PlaneSettings pluginId="pockymoe.plane" load={load} save={save} connections={{ renderPicker } as never} />
    </PluginProvider>,
  ));
  await act(async () => {});
  expect(container.textContent).toContain('Agent writes');
  expect(container.querySelector('[data-picker="plane_api"]')).not.toBeNull();
  const box = labelled('Let agents create Plane work items');
  expect(box.checked).toBe(false);
  await act(async () => box.click());
  await act(async () => button('Save')!.click());
  const body = save.mock.calls[0]![0] as { values: Record<string, unknown> };
  expect(body.values.agentCreate).toBe(true);
  expect(body.values.writeConnectionId).toBe('');
});
