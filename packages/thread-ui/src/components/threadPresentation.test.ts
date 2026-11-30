import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import { threadStatusLabel, turnStatusLabel, formatMessageTimestamp, formatPreciseMessageTimestamp, formatRelativeTime } from './threadPresentation';

afterEach(() => vi.useRealTimers());

describe.each([
  [formatMessageTimestamp, false],
  [formatPreciseMessageTimestamp, true],
] as const)('message timestamp (precise=%s)', (format, precise) => {
  const timeOptions: Intl.DateTimeFormatOptions = {
    hour: 'numeric', minute: '2-digit', ...(precise ? { second: '2-digit' } : {}),
  };

  it('shows only time for the current local calendar day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 5, 23, 59));
    const date = new Date(2026, 8, 5, 0, 1, 12);
    expect(format(date.toISOString())).toBe(date.toLocaleTimeString([], timeOptions));
  });

  it('includes the date across local midnight, even less than a minute ago', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 5, 0, 0, 10));
    const date = new Date(2026, 8, 4, 23, 59, 50);
    expect(format(date.toISOString())).toBe(date.toLocaleString([], {
      ...timeOptions, month: 'short', day: 'numeric',
    }));
  });

  it('includes the year for a different year', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 5));
    const date = new Date(2025, 8, 5, 12, 30, 15);
    expect(format(date.toISOString())).toBe(date.toLocaleString([], {
      ...timeOptions, year: 'numeric', month: 'short', day: 'numeric',
    }));
  });

  it('handles a missing timestamp', () => {
    expect(format(null)).toBe('Time unavailable');
  });
});

it('labels uncertain backend state without claiming completion or a user interrupt', () => {
  expect(threadStatusLabel('recovering')).toBe('Confirming status');
  expect(turnStatusLabel('recovering')).toBe('Confirming status');
});

describe('formatRelativeTime', () => {
  afterEach(() => setLocale('en'));

  it('formats seconds, minutes, hours, days and older dates across locales', () => {
    const now = Date.UTC(2026, 10, 29, 20, 0, 0);
    setLocale('en');
    expect(formatRelativeTime(now - 10_000, now)).toBe('just now');
    expect(formatRelativeTime(now - 3 * 60_000, now)).toContain('3');
    expect(formatRelativeTime(now - 2 * 3_600_000, now)).toContain('2');
    expect(formatRelativeTime(now - 4 * 86_400_000, now)).toContain('4');
    expect(formatRelativeTime(Date.UTC(2025, 0, 15), now)).toContain('2025');

    setLocale('zh-CN');
    expect(formatRelativeTime(now - 10_000, now)).toBe('刚刚');
    expect(formatRelativeTime(now - 3 * 60_000, now)).toContain('3');
    expect(formatRelativeTime(null, now)).toBe('时间不可用');
  });
});
