// @vitest-environment jsdom

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ThreadAnsweredRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { AnsweredRequest } from './AnsweredRequest';
import { withAnsweredRequests } from './answeredRequests';

const at = (second: number) => `2026-12-28T10:00:${String(second).padStart(2, '0')}.000Z`;
const record = (over: Partial<ThreadAnsweredRequestDto> = {}): ThreadAnsweredRequestDto => ({
  id: 'r', itemId: 'call-1', kind: 'permissionRequest', operation: 'command', outcome: 'allowed', subject: 'npm install', createdAt: at(5), ...over,
});
const item = (id: string, kind: ThreadHistoryItemDto['kind'], second: number, over: Partial<ThreadHistoryItemDto> = {}): ThreadHistoryItemDto => ({ id, kind, text: id, createdAt: at(second), ...over });
const said = (value: ThreadAnsweredRequestDto, alone = false) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<AnsweredRequest record={value} alone={alone} />);
  return host.textContent;
};

describe('an answered request', () => {
  it('says who decided what, and names the operation only on its own', () => {
    expect(said(record({ option: 'Allow once' }))).toBe('You allowed this');
    expect(said(record({ option: 'Always allow' }))).toBe('You chose: Always allow');
    expect(said(record({ outcome: 'denied', message: 'keep dist' }))).toBe('You denied this: keep dist');
    expect(said(record({ sender: { userId: 'u1', name: 'Ada' } }), true)).toBe('Ada allowed thisnpm install');
    expect(said(record({ kind: 'planDecision', operation: 'plan', outcome: 'denied', message: 'smaller steps' }), true)).toBe('You asked to keep planning: smaller steps');
  });
  it('shows each answer under its question, and never a secret', () => {
    const text = said(record({ kind: 'requestUserInput', operation: null, outcome: 'answered', answers: [
      { question: 'Where?', answers: ['Here (Recommended)', 'There'] }, { question: 'Token', answers: [], secret: true }] }));
    expect(text).toBe('Where?Here, ThereTokenAnswered (not kept)');
  });
});

describe('where answers stand in a turn', () => {
  const working = { allLoaded: true, ended: false };
  const ids = (items: ThreadHistoryItemDto[]) => items.map((entry) => entry.id);
  it('leaves an approval to the row of its operation', () => {
    const items = [item('turn:call-1', 'commandExecution', 4)];
    expect(withAnsweredRequests(items, [record()], working)).toEqual(items);
    // The operation is not loaded yet: the approval comes with it.
    expect(withAnsweredRequests([], [record()], { ...working, allLoaded: false })).toEqual([]);
    expect(ids(withAnsweredRequests([item('p', 'userMessage', 1)], [record({ itemId: 'gone' })], working))).toEqual(['p', 'answered:r']);
  });
  it('places an answer after what asked, or by time', () => {
    const answer = record({ kind: 'requestUserInput', outcome: 'answered', itemId: null });
    const items = [item('p', 'userMessage', 1), item('a', 'agentMessage', 2), item('b', 'commandExecution', 7)];
    expect(ids(withAnsweredRequests(items, [answer], working))).toEqual(['p', 'a', 'answered:r', 'b']);
    // A finished turn ends with its message, which went on after the answer.
    expect(ids(withAnsweredRequests(items.slice(0, 2), [answer], working))).toEqual(['p', 'a', 'answered:r']);
    expect(ids(withAnsweredRequests(items.slice(0, 2), [answer], { ...working, ended: true }))).toEqual(['p', 'answered:r', 'a']);
    expect(ids(withAnsweredRequests(items, [{ ...answer, itemId: 'p' }], working))).toEqual(['p', 'answered:r', 'a', 'b']);
  });
});
