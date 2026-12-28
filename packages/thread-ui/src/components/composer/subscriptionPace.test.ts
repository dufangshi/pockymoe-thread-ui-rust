import { describe, expect, it } from 'vitest';
import { paceTime, subscriptionRunOut } from './subscriptionPace';

const MIN = 60_000, HOUR = 60 * MIN;
const reset = Date.parse('2026-12-28T16:40:00.000Z');
const start = reset - 5 * HOUR;
/** A five-hour window, `elapsed` ms after it started. */
const five = (usedPercent: number, elapsed: number, warned = false) => {
  const now = start + elapsed;
  return subscriptionRunOut({ durationMinutes: 300, usedPercent, resetsAt: new Date(reset).toISOString() }, { observedAt: new Date(now).toISOString(), now, warned });
};

describe('subscriptionRunOut', () => {
  it('projects the average pace of the window so far', () => {
    // 75% in two hours: the rest lasts another 40 minutes.
    expect(five(75, 2 * HOUR)).toBe(start + 2 * HOUR + 40 * MIN);
  });

  it('says nothing when the allowance lasts', () => {
    expect(five(40, 2 * HOUR)).toBeNull();
    expect(five(50, 2.5 * HOUR)).toBeNull();
    expect(five(0, 2 * HOUR)).toBeNull();
  });

  it('says nothing early in a window or on little use', () => {
    expect(five(60, 30 * MIN)).toBeNull();
    expect(five(24, 50 * MIN)).toBeNull();
    expect(five(60, 50 * MIN)).not.toBeNull();
  });

  it('says nothing once it is used up, over, or without the facts', () => {
    expect(five(100, 2 * HOUR)).toBeNull();
    expect(five(80, 6 * HOUR)).toBeNull();
    const window = { durationMinutes: 300, usedPercent: 80, resetsAt: new Date(reset).toISOString() };
    const at = { observedAt: new Date(start + 2 * HOUR).toISOString(), now: start + 2 * HOUR };
    expect(subscriptionRunOut({ ...window, durationMinutes: null }, at)).toBeNull();
    expect(subscriptionRunOut({ ...window, resetsAt: null }, at)).toBeNull();
    expect(subscriptionRunOut({ ...window, resetsAt: new Date(reset + 9 * HOUR).toISOString() }, at)).toBeNull();
    expect(subscriptionRunOut(window, { ...at, observedAt: 'never' })).toBeNull();
  });

  it('does not blink when the pace is close to lasting', () => {
    // 61% after three hours would run out five minutes before the reset.
    const elapsed = 3 * HOUR;
    expect(five(61, elapsed)).toBeNull();
    expect(five(61, elapsed, true)).not.toBeNull();
    expect(five(60, elapsed, true)).toBeNull();
  });

  it('never names a time that has passed', () => {
    const observedAt = new Date(start + 4 * HOUR).toISOString();
    const now = start + 4 * HOUR + 20 * MIN;
    expect(subscriptionRunOut({ durationMinutes: 300, usedPercent: 97, resetsAt: new Date(reset).toISOString() }, { observedAt, now })).toBe(now);
  });

  it('rounds to five minutes, and to the hour in a window of days', () => {
    expect(five(71, 2 * HOUR)! % (5 * MIN)).toBe(0);
    const week = 7 * 24 * HOUR, now = reset - week + 2 * 24 * HOUR;
    const at = subscriptionRunOut({ durationMinutes: 10_080, usedPercent: 63, resetsAt: new Date(reset).toISOString() }, { observedAt: new Date(now).toISOString(), now });
    expect(at! % HOUR).toBe(0);
  });
});

describe('paceTime', () => {
  it('gives the clock today and the date on another day', () => {
    const now = new Date(2026, 11, 28, 13, 0).getTime();
    expect(paceTime(new Date(2026, 11, 28, 14, 20).getTime(), now, 'zh-CN')).toBe('14:20');
    expect(paceTime(new Date(2026, 11, 30, 9, 0).getTime(), now, 'zh-CN')).toMatch(/12月30日.*09:00/);
  });
});
