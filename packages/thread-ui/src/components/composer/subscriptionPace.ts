import type { AgentSubscriptionUsageWindowDto } from '@pockymoe/shared';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** What must be known before a pace says anything: enough of the window behind
    us and enough of it used, so one early burst does not raise the alarm. */
const MIN_ELAPSED_SHARE = 0.15;
const MIN_ELAPSED = 20 * MINUTE;
const MIN_USED = 25;
/** It has to run out clearly before the reset to start warning… */
const MIN_LEAD_SHARE = 0.05;

/** When the window runs out if it goes on as it has so far, or null when it
    lasts, or when there is too little to tell. `warned` keeps a warning that is
    already shown until the pace really lasts to the reset, so it does not blink
    as the percentage moves by one. */
export function subscriptionRunOut(
  window: Pick<AgentSubscriptionUsageWindowDto, 'durationMinutes' | 'usedPercent' | 'resetsAt'>,
  { observedAt, now, warned = false }: { observedAt: string; now: number; warned?: boolean },
): number | null {
  const resets = window.resetsAt ? Date.parse(window.resetsAt) : NaN;
  const observed = Date.parse(observedAt);
  const duration = (window.durationMinutes ?? 0) * MINUTE;
  const used = window.usedPercent;
  if (!Number.isFinite(resets) || !Number.isFinite(observed) || !(duration > 0) || !(used >= MIN_USED) || used >= 100 || resets <= now) return null;
  const elapsed = observed - (resets - duration);
  // More than the window's own length behind us: its length is not what it says.
  if (elapsed < Math.max(MIN_ELAPSED, duration * MIN_ELAPSED_SHARE) || elapsed > duration) return null;
  const runsOut = observed + (elapsed * (100 - used)) / used;
  const lead = warned ? 0 : duration * MIN_LEAD_SHARE;
  if (runsOut >= resets - lead) return null;
  // The numbers are whole percents: five minutes, or an hour in a window of days.
  const step = duration > DAY ? 60 * MINUTE : 5 * MINUTE;
  return Math.max(now, Math.round(runsOut / step) * step);
}

/** A clock time today, with the date on any other day. */
export function paceTime(at: number, now: number, locale: string) {
  const date = new Date(at);
  const time = { hour: '2-digit', minute: '2-digit', hour12: false } as const;
  return new Date(now).toDateString() === date.toDateString()
    ? date.toLocaleTimeString(locale, time)
    : date.toLocaleString(locale, { month: 'short', day: 'numeric', ...time });
}
