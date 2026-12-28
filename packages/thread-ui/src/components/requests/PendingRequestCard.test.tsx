// @vitest-environment jsdom

import type { ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setLocale } from '../../i18n';
import { PendingRequestCard, type PendingRequestCardProps } from './PendingRequestCard';
import { permissionOptionLabel, requestReason, requestTopic } from './requestPresentation';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Questions = ThreadActionRequestDto['questions'];
/** Each source's request as the Supervisor sends it (crates/runtime/src). */
const permission = (question: string, options: Array<string | [string, string]>): Questions => [{
  id: 'permission', header: 'Permission', question, isOther: false, isSecret: false,
  options: options.map((option) => typeof option === 'string' ? { label: option, description: '' } : { label: option[0], description: option[1] }),
}];
const request = (kind: ThreadActionRequestDto['kind'], questions: Questions, extra: Partial<ThreadActionRequestDto> = {}): ThreadActionRequestDto => ({
  id: 'req-1', kind, title: 'Run the focused regression checks?', description: null, turnId: 'turn-1', itemId: null,
  createdAt: '2026-11-26T00:00:00Z', questions, ...extra,
});
const acpOptions: Array<[string, string]> = [['Allow once', 'allow once'], ['Always allow', 'allow always'], ['Reject', 'reject once']];

let root: Root;
let host: HTMLDivElement;
beforeEach(() => { setLocale('en', false); sessionStorage.clear(); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); setLocale('en', false); });

let serial = 0;
/** Every request gets its own id: a half-written answer is kept by id. */
function show(value: ThreadActionRequestDto, props: Partial<PendingRequestCardProps> = {}) {
  const shown = value.id === 'req-1' ? { ...value, id: `req-${++serial}` } : value;
  const onRespond = vi.fn<NonNullable<PendingRequestCardProps['onRespond']>>();
  act(() => root.render(<PendingRequestCard key={shown.id} request={shown} onRespond={onRespond} {...props} />));
  return { id: shown.id, onRespond };
}
/** The buttons themselves; the farther-reaching answers are in `ways()`. */
const labels = () => [...host.querySelectorAll('.request-card-actions button:not([aria-haspopup]):not([role])')].map((entry) => entry.textContent);
const moreWays = () => host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
async function ways() {
  if (!moreWays()) return [];
  if (!host.querySelector('[role="menu"]')) await act(async () => { moreWays()!.click(); });
  return [...host.querySelectorAll('[role="menuitem"]')].map((entry) => entry.textContent);
}
const button = (label: string) => [...host.querySelectorAll('button')].find((entry) => entry.textContent === label);
const press = async (label: string) => { await act(async () => { button(label)!.click(); }); };
const option = (label: string) => [...host.querySelectorAll<HTMLLabelElement>('.request-card-option')].find((entry) => entry.querySelector('b')!.textContent!.startsWith(label))!;
const pick = async (label: string) => { await act(async () => { option(label).querySelector('input')!.click(); }); };
async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const enter = async (field: Element, init: KeyboardEventInit = {}) => { await act(async () => { field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })); }); };

describe('an approval', () => {
  it('shows the whole command and what each choice does, without repeating itself', async () => {
    const { id, onRespond } = show(request('permissionRequest', permission('cargo test --all', acpOptions), { title: 'cargo test --all', description: 'execute: cargo test --all' }));
    expect(host.querySelector('h3')!.textContent).toBe('Run this command?');
    expect(host.querySelector('.request-card-command')!.textContent).toBe('cargo test --all');
    expect(host.querySelector('.request-card-reason')).toBeNull();
    // The lasting permission is one step away from the quick yes.
    expect(labels()).toEqual(['Allow once', 'Deny']);
    expect(await ways()).toEqual(['Always allow']);
    await press('Always allow');
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { permission: { answers: ['Always allow'] } } });
  });

  it.each([
    ['the fake fixture (no questions)', request('permissionRequest', [])],
    ['ACP without options', request('permissionRequest', permission('Run cargo test', []))],
    ['a plan decision without options', request('planDecision', [])],
  ])('still has a way out for %s', async (_name, value) => {
    const { id, onRespond } = show(value);
    expect(labels()).toEqual(['Approve', 'Deny']);
    await press('Approve');
    expect(onRespond).toHaveBeenLastCalledWith(id, { allow: true });
    await press('Deny');
    expect(onRespond).toHaveBeenLastCalledWith(id, { allow: false });
  });

  it.each([
    ['native Codex command', ['Yes, proceed', 'Yes, and don\'t ask again for commands that start with `git add`', 'No, continue without running it', 'No, and tell Codex what to do differently'],
      ['Allow once', 'Deny, let it continue'], ['Always allow commands starting with git add', 'Deny and explain…'], 'No, continue without running it'],
    ['native Claude tool', ['Yes', 'Yes, and don\'t ask again for Bash(cargo test:*)', 'No'], ['Allow once', 'Deny'], ['Always allow Bash(cargo test:*)']],
    ['native Claude plan', ['Yes, manually approve edits', 'Yes, and auto-accept edits', 'No, keep planning'], ['Start, ask before each edit', 'Keep planning'], ['Start, accept edits automatically']],
    ['ACP Claude plan', ['Yes, and manually approve edits', 'No, keep planning'], ['Start, ask before each edit', 'Keep planning'], []],
    ['wording nobody has seen', ['Implement', 'Revise'], ['Implement', 'Revise'], []],
  ])('names the choices of %s plainly and sends the harness its own words', async (_name, sent, shown, menu, refusal: string = sent.at(-1)!) => {
    const { id, onRespond } = show(request('permissionRequest', permission('Run cargo test', sent)));
    expect(labels()).toEqual(shown);
    expect(await ways()).toEqual(menu);
    await press(shown.at(-1)!);
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { permission: { answers: [refusal] } } });
  });

  it('asks once more before a command that cannot be taken back', async () => {
    const { id, onRespond } = show(request('permissionRequest', permission('git push --force origin main', acpOptions), { operation: 'command', acceptsMessage: true }));
    expect(host.querySelector('.request-card-danger')!.textContent).toBe('This throws away changes that may exist nowhere else.');
    await press('Allow once');
    const dialog = document.querySelector('[role="alertdialog"], [role="dialog"]')!;
    expect(dialog.textContent).toContain('git push --force origin main');
    expect(onRespond).not.toHaveBeenCalled();
    await act(async () => { [...dialog.querySelectorAll('button')].find((entry) => entry.textContent === 'Allow once')!.click(); });
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { permission: { answers: ['Allow once'] } } });
    // Refusing needs no second question.
    await press('Deny');
    expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
    expect(onRespond).toHaveBeenLastCalledWith(id, { answers: { permission: { answers: ['Reject'] } } });
  });

  it('offers a plan one way to start, the others in a menu, and what to change', async () => {
    const { id, onRespond } = show(request('permissionRequest', permission('Ready?', ['Yes, manually approve edits', 'Yes, and auto-accept edits', 'No, keep planning']), { operation: 'plan', acceptsMessage: true }));
    expect(labels()).toEqual(['Start, ask before each edit', 'Say what to change…']);
    expect(await ways()).toEqual(['Start, accept edits automatically', 'Keep planning']);
    await press('Keep planning');
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { permission: { answers: ['No, keep planning'] } } });
  });

  it('starts a long change on its first lines', async () => {
    const lines = Array.from({ length: 30 }, (_, index) => `+line ${index + 1}`);
    const item: ThreadHistoryItemDto = { id: 'x', kind: 'fileChange', text: 'a.ts', detailText: `--- a.ts\n+++ a.ts\n@@ -0,0 +1,30 @@\n${lines.join('\n')}` };
    show(request('permissionRequest', permission('Edit a.ts', acpOptions)), { item });
    const text = () => host.querySelector('.request-card-diff')!.textContent!;
    expect(text()).toContain('line 12');
    expect(text()).not.toContain('line 13');
    await act(async () => { host.querySelector<HTMLButtonElement>('.request-card-more')!.click(); });
    expect(text()).toContain('line 30');
  });

  it('says the choices in the reader\'s language', async () => {
    act(() => setLocale('zh-CN', false));
    show(request('permissionRequest', permission('cargo test', acpOptions), { description: 'execute: cargo test' }));
    expect(host.querySelector('h3')!.textContent).toBe('要运行这条命令吗？');
    expect(labels()).toEqual(['允许一次', '拒绝']);
    expect(await ways()).toEqual(['始终允许']);
  });

  it('shows the change an edit would make', () => {
    const item: ThreadHistoryItemDto = { id: 'turn-1:call-1', kind: 'fileChange', text: 'src/a.ts', detailText: '@@ -1 +1 @@\n-old line\n+new line\n' };
    show(request('permissionRequest', permission('Edit src/a.ts', acpOptions)), { item });
    expect(host.querySelector('h3')!.textContent).toBe('Change files?');
    expect(host.querySelector('.request-card-diff')!.textContent).toContain('new line');
  });

  it('shows a plan as the document it is', () => {
    show(request('permissionRequest', permission('Ready to code?', acpOptions), { title: 'Ready to code?', description: 'switch mode: # Plan\n\n1. Clamp it\n2. Test it' }));
    expect(host.querySelector('h3')!.textContent).toBe('Start with this plan?');
    expect(host.querySelectorAll('.request-card-plan li')).toHaveLength(2);
    expect(host.querySelector('.request-card-plan')!.textContent).not.toContain('switch mode');
  });

  it('sends words along with a refusal, only where the device takes them', async () => {
    show(request('permissionRequest', permission('cargo test', acpOptions)));
    expect(button('Deny and explain…')).toBeUndefined();
    const { id, onRespond } = show(request('permissionRequest', permission('cargo test', acpOptions), { acceptsMessage: true }));
    await press('Deny and explain…');
    const field = host.querySelector('textarea')!;
    expect(button('Deny and send')!.disabled).toBe(true);
    await type(field, '  Only the unit tests ');
    // Enter picks an input method's candidate first.
    await enter(field, { isComposing: true });
    expect(onRespond).not.toHaveBeenCalled();
    await enter(field);
    expect(onRespond).toHaveBeenCalledWith(id, { allow: false, message: 'Only the unit tests' });
  });

  it('gives Codex\'s own refusal with words the field instead of a second action', async () => {
    const { onRespond } = show(request('permissionRequest', permission('ls', ['Yes, proceed', 'No, and tell Codex what to do differently']), { acceptsMessage: true }));
    expect(labels()).toEqual(['Allow once', 'Deny and explain…']);
    await press('Deny and explain…');
    expect(onRespond).not.toHaveBeenCalled();
    expect(host.querySelector('textarea')).not.toBeNull();
    await press('Back');
    expect(labels()).toEqual(['Allow once', 'Deny and explain…']);
  });

  it('greys every action out for a viewer who cannot answer', () => {
    show(request('permissionRequest', [], { acceptsMessage: true }), { onRespond: undefined });
    expect([...host.querySelectorAll('button')].map((entry) => entry.disabled)).toEqual([true, true, true]);
  });

  it('ignores a press meant for the card it replaced', async () => {
    const { onRespond } = show(request('permissionRequest', []), { armedAt: performance.now() + 10_000 });
    await press('Approve');
    expect(onRespond).not.toHaveBeenCalled();
  });
});

describe('an answer on its way', () => {
  it('locks the card, says so on the pressed button, and offers it again when it did not get through', async () => {
    let fail!: (error: Error) => void;
    const onRespond = vi.fn<NonNullable<PendingRequestCardProps['onRespond']>>()
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; })).mockResolvedValue(undefined);
    const { id } = show(request('permissionRequest', permission('ls', acpOptions)), { onRespond });
    await press('Allow once');
    expect(labels()).toEqual(['Submitting...', 'Deny']);
    expect([...host.querySelectorAll('.request-card-actions button')].every((entry) => (entry as HTMLButtonElement).disabled)).toBe(true);
    await press('Deny');
    expect(onRespond).toHaveBeenCalledTimes(1);
    await act(async () => { fail(new Error('Device is offline')); });
    expect(host.querySelector('.request-card-failed')!.textContent).toContain('Your answer did not get through');
    await press('Retry');
    expect(onRespond).toHaveBeenLastCalledWith(id, { answers: { permission: { answers: ['Allow once'] } } });
    expect(host.querySelector('.request-card-failed')).toBeNull();
  });

  it('reports a request that was already settled', async () => {
    const onGone = vi.fn();
    show(request('permissionRequest', []), { onRespond: async () => 'gone' as const, onGone });
    await press('Deny');
    expect(onGone).toHaveBeenCalledTimes(1);
  });
});

describe('a question', () => {
  const choice = (extra: Partial<Questions[number]> = {}): Questions[number] => ({
    id: 'limit', header: 'Limit', question: 'How many lines?', isOther: true, isSecret: false,
    options: [{ label: '55k (Recommended)', description: 'Raise the limit' }, { label: '50k', description: '' }], ...extra,
  });

  it('shows each choice with its explanation and sends the chosen label', async () => {
    const { id, onRespond } = show(request('requestUserInput', [choice()]));
    expect(option('55k').querySelector('small')!.textContent).toBe('Raise the limit');
    expect(option('55k').querySelector('em')!.textContent).toBe('Recommended');
    expect(button('Submit')!.disabled).toBe(true);
    await pick('55k');
    await press('Submit');
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { limit: { answers: ['55k (Recommended)'] } } });
  });

  it('takes the person\'s own words in place of one choice, and beside several', async () => {
    const one = show(request('requestUserInput', [choice()]));
    await pick('50k');
    await type(host.querySelector('.request-card-own input')!, 'no limit');
    expect(option('50k').querySelector('input')!.checked).toBe(false);
    await enter(host.querySelector('.request-card-own input')!);
    expect(one.onRespond).toHaveBeenCalledWith(one.id, { answers: { limit: { answers: ['no limit'] } } });
    const many = show(request('requestUserInput', [choice({ multiSelect: true })]));
    await pick('55k'); await pick('50k');
    await type(host.querySelector('.request-card-own input')!, 'and docs');
    await press('Submit');
    expect(many.onRespond).toHaveBeenCalledWith(many.id, { answers: { limit: { answers: ['55k (Recommended)', '50k', 'and docs'] } } });
  });

  const publish: Questions[number] = { id: 'publish', header: 'Publish', question: 'Publish it?', isOther: false, isSecret: false, options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }] };
  const note: Questions[number] = { id: 'note', header: 'Note', question: 'Anything else?', isOther: true, isSecret: false, optional: true, options: null };

  it('waits for the required questions, and says how far along it is', async () => {
    const { id, onRespond } = show(request('requestUserInput', [choice({ isOther: false }), publish]));
    expect(button('Submit0/2')).toBeDefined();
    await pick('50k');
    expect(button('Submit1/2')!.title).toBe('1 question left');
    await pick('No');
    await press('Submit');
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { limit: { answers: ['50k'] }, publish: { answers: ['No'] } } });
  });

  it('asks three or more one at a time, and keeps what was answered when going back', async () => {
    const { id, onRespond } = show(request('requestUserInput', [choice({ isOther: false }), publish, note]));
    const asked = () => [...host.querySelectorAll('.request-card-ask')].map((entry) => entry.textContent);
    expect(asked()).toEqual(['How many lines?']);
    expect(host.querySelector('.request-card-step')!.textContent).toBe('Question 1 of 3');
    expect(button('Previous')).toBeUndefined();
    expect(button('Next')!.disabled).toBe(true);
    await pick('50k');
    await press('Next');
    expect(asked()).toEqual(['Publish it?']);
    await pick('No');
    await press('Previous');
    expect(option('50k').querySelector('input')!.checked).toBe(true);
    await press('Next');
    await press('Next');
    // The last one may be left out.
    expect(asked()).toEqual(['Anything else?']);
    await press('Submit');
    expect(onRespond).toHaveBeenCalledWith(id, { answers: { limit: { answers: ['50k'] }, publish: { answers: ['No'] } } });
  });

  it('takes a digit for an answer, but not while typing one', async () => {
    show(request('requestUserInput', [choice()]));
    const digit = async (target: Element, key: string) => { await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); }); };
    await digit(button('Submit')!, '2');
    expect(option('50k').querySelector('input')!.checked).toBe(true);
    await digit(host.querySelector('.request-card-own input')!, '1');
    expect(option('50k').querySelector('input')!.checked).toBe(true);
    await digit(button('Submit')!, '7');
    expect(option('50k').querySelector('input')!.checked).toBe(true);
  });

  it('can be declined before anything is chosen, or submitted when it asks for nothing', async () => {
    const first = show(request('requestUserInput', [choice()]));
    await press('Decline');
    expect(first.onRespond).toHaveBeenCalledWith(first.id, { allow: false });
    const empty = show(request('requestUserInput', []));
    await press('Submit');
    expect(empty.onRespond).toHaveBeenCalledWith(empty.id, { answers: {} });
  });

  it('keeps a half-written answer for the next visit, but never a secret on disk', async () => {
    const value = { ...request('requestUserInput', [choice(), choice({ id: 'token', isSecret: true, options: null })]), id: 'kept' };
    show(value);
    await pick('50k');
    await type(host.querySelector('input[type=password]')!, 'hunter2');
    act(() => root.render(null));
    show(value);
    expect(option('50k').querySelector('input')!.checked).toBe(true);
    expect(JSON.stringify({ ...sessionStorage })).toContain('50k');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('hunter2');
    await press('Submit');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('50k');
  });
});

describe('what a request is about', () => {
  it.each([
    [{ description: 'execute: ls' }, undefined, 'command'],
    [{ description: 'Review this edit operation before continuing.' }, undefined, 'edit'],
    [{ description: 'fetch: https://example.com' }, undefined, 'network'],
    [{ description: 'read: /etc/hosts' }, undefined, 'read'],
    [{ description: 'switch mode: # Plan' }, undefined, 'plan'],
    [{ title: 'Implement this plan?' }, undefined, 'plan'],
    [{ title: 'Edit files' }, undefined, 'edit'],
    [{}, 'commandExecution', 'command'],
    [{ description: 'Something new' }, undefined, 'tool'],
  ] as const)('%j with %s is %s', (extra, kind, topic) => {
    expect(requestTopic(request('permissionRequest', [], extra), kind ? { id: 'x', kind, text: '' } : null)).toBe(topic);
  });

  it('keeps a reason, and drops words that only repeat the subject', () => {
    expect(requestReason(request('permissionRequest', permission('ls', []), { title: 'ls', description: 'execute: ls' }))).toBeNull();
    expect(requestReason(request('permissionRequest', permission('ls', []), { title: 'ls', description: 'Needs to look outside the workspace' }))).toBe('Needs to look outside the workspace');
    expect(permissionOptionLabel('Yes, proceed (Recommended)')).toBe('Allow once');
  });
});
