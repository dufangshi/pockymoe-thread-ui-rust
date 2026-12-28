// @vitest-environment jsdom
import { act } from 'react';
import type { AutoReviewDto, ThreadActionRequestDto, ThreadAnsweredRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { confirmAsync } from '../menu/confirmAsync';
import { LogRow } from '../timeline/TranscriptLog';
import { AnsweredRequestsContext } from './answeredRequests';
import { PendingRequestCard } from './PendingRequestCard';
import { ReviewRequestsContext, type ReviewRequests } from './reviewRequests';

vi.mock('../menu/confirmAsync', () => ({ confirmAsync: vi.fn(async () => true) }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let host: HTMLDivElement;
beforeEach(() => { setLocale('en', false); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.mocked(confirmAsync).mockClear(); });

const ID = 'review:t1:cmd';
const show = (autoReview: AutoReviewDto, { requests = { pending: [] }, answered = [] }: { requests?: ReviewRequests; answered?: ThreadAnsweredRequestDto[] } = {}) => {
  const item: ThreadHistoryItemDto = { id: 'cmd', kind: 'commandExecution', text: 'rm -rf build', status: autoReview.status === 'approved' ? 'completed' : 'failed', autoReview };
  act(() => root.render(
    <AnsweredRequestsContext.Provider value={answered}><ReviewRequestsContext.Provider value={requests}><LogRow item={item} /></ReviewRequestsContext.Provider></AnsweredRequestsContext.Provider>,
  ));
};
const allow = () => [...host.querySelectorAll('button')].find((button) => /Allow anyway|Submitting/.test(button.textContent ?? ''));
const denied = { status: 'denied', reason: 'Deletes files.', requestId: ID, allow: { action: 'x' } } as const;

it('marks an approved row quietly and gives a stopped one its reason', () => {
  show({ status: 'approved' });
  expect(host.querySelector('[role=img][aria-label="Approved automatically"]')).toBeTruthy();
  expect(host.querySelector('.auto-review-note')).toBeNull();
  show(denied);
  expect(host.querySelector('.auto-review-note')!.textContent).toBe('Stopped by automatic review: Deletes files.');
  expect(host.querySelector('.tlog-tag')!.textContent).toBe('Not run');
  show({ status: 'unchecked' });
  expect(host.querySelector('.auto-review-note')!.textContent).toBe('Automatic review gave no verdict');
});

it('lets the reader allow it after a second look, and says when that failed', async () => {
  const respond = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  show(denied, { requests: { respond, pending: [] } });
  await act(async () => allow()!.click());
  expect(vi.mocked(confirmAsync).mock.calls[0]![0].description).toContain('rm -rf build\n\nDeletes files.');
  expect(respond).toHaveBeenCalledTimes(1);
  const [id, input] = respond.mock.calls[0]!;
  expect(id).toBe(ID);
  expect(input.answers.review.answers[0]).toContain('rm -rf build');
  expect(host.querySelector('.auto-review-note')!.outerHTML).toContain('offline');
  vi.mocked(confirmAsync).mockResolvedValueOnce(false);
  await act(async () => allow()!.click());
  expect(respond).toHaveBeenCalledTimes(1);
});

it('offers it only while nobody has decided and the harness can take it back', () => {
  const respond = vi.fn();
  show(denied, { requests: { respond, pending: [ID] } });
  expect(allow()).toBeUndefined();
  show(denied, { requests: { respond, pending: [] }, answered: [{ id: ID, itemId: 'cmd', kind: 'permissionRequest', outcome: 'allowed', subject: 'rm -rf build', createdAt: '2026-01-01T00:00:00Z' }] });
  expect(allow()).toBeUndefined();
  expect(host.textContent).toContain('You allowed this');
  show({ status: 'denied', reason: 'No.' }, { requests: { respond, pending: [] } });
  expect(allow()).toBeUndefined();
  show(denied);
  expect(allow()).toBeUndefined();
});

it('says on the card why the reader is asked, and sends the words that go with a yes', async () => {
  const request: ThreadActionRequestDto = {
    id: ID, kind: 'permissionRequest', title: 'make', description: 'The reviewer timed out.', turnId: 't1', itemId: 'cmd', createdAt: '2026-01-01T00:00:00Z', operation: 'command', acceptsMessage: true,
    questions: [{ id: 'permission', header: 'Permission', question: 'make', isOther: false, isSecret: false, options: [{ label: 'Yes', description: 'allow once' }, { label: 'No', description: 'reject once' }] }],
  };
  const respond = vi.fn(async () => {});
  act(() => root.render(<PendingRequestCard request={request} onRespond={respond} />));
  expect(host.textContent).toContain('Automatic review gave no verdict, so this is up to you.');
  await act(async () => host.querySelector<HTMLButtonElement>('.is-once')!.click());
  expect(respond).toHaveBeenCalledWith(ID, { answers: { permission: { answers: ['Yes'] }, review: { answers: [expect.stringContaining('make')] } } });
});
