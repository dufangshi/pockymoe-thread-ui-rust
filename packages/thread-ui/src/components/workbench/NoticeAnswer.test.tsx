// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { NoticeAnswer } from './NoticeAnswer';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let host: HTMLDivElement;
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'], now: 10_000 }); setLocale('en', false); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });
const press = async (label: string, at = 0) => { await act(async () => { [...host.querySelectorAll('button')].filter((entry) => entry.textContent === label)[at]!.click(); }); };

describe('answering from the bell', () => {
  it('sends once, and the next row ignores the same click', async () => {
    const onAnswer = vi.fn(async () => {});
    act(() => root.render(<><NoticeAnswer threadKey="d:1" requestId="a" onAnswer={onAnswer} /><NoticeAnswer threadKey="d:2" requestId="b" onAnswer={onAnswer} /></>));
    await press('Allow once');
    expect(onAnswer).toHaveBeenCalledWith('d:1', 'a', true);
    await press('Allow once');
    expect(onAnswer).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    await press('Deny', 1);
    expect(onAnswer).toHaveBeenLastCalledWith('d:2', 'b', false);
  });
  it('says that an answer did not get through and sends it again', async () => {
    vi.advanceTimersByTime(5000);
    const onAnswer = vi.fn(async () => {}).mockRejectedValueOnce(new Error('Device is offline'));
    act(() => root.render(<NoticeAnswer threadKey="d:1" requestId="a" onAnswer={onAnswer} />));
    await press('Allow once');
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('Your answer did not get through');
    await press('Allow once');
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });
});
