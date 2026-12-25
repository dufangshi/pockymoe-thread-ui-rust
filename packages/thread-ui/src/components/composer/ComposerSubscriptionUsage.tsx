import { getLocale } from '../../i18n';
import { translate, useI18n } from '../../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { useVisibleClock } from '../../visibleClock';
import { ComposerMenuSurface } from './ComposerMenuSurface';
import type {
  AgentSubscriptionUsageDto,
  AgentSubscriptionUsageWindowDto,
} from '@pockymoe/shared';

export interface SubscriptionUsageModel {
  id?: string | null | undefined;
  displayName?: string | null | undefined;
}

export interface SubscriptionUsageGroupSection {
  id: string;
  label: string;
  models: string[];
  windows: AgentSubscriptionUsageWindowDto[];
  active: boolean;
}

const EFFORT_SUFFIX = /\s*\((?:low|medium|high|xhigh|max)\)$/i;
const SLUG_EFFORT_SUFFIX = /(?:^|\s)(?:low|medium|high|xhigh|max)$/;

function isActiveWindow(window: AgentSubscriptionUsageWindowDto, now: number) {
  return (
    Number.isFinite(window.usedPercent) &&
    window.usedPercent >= 0 &&
    (!window.resetsAt || new Date(window.resetsAt).getTime() > now)
  );
}

function normalizeDisplayName(value: string) {
  return value.trim().toLowerCase();
}

function stripEffortDisplayName(value: string) {
  return value.trim().replace(EFFORT_SUFFIX, '').trim().toLowerCase();
}

function normalizeModelSlug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function stripEffortSlug(value: string) {
  return normalizeModelSlug(value).replace(SLUG_EFFORT_SUFFIX, '').trim();
}

function pickActiveGroupIndex(
  groups: ReadonlyArray<{ id: string; models: string[] }>,
  model?: SubscriptionUsageModel | null,
) {
  const displayName = model?.displayName?.trim() ?? '';
  if (displayName) {
    const exact = normalizeDisplayName(displayName);
    const exactMatch = groups.findIndex((group) =>
      group.models.some((entry) => normalizeDisplayName(entry) === exact),
    );
    if (exactMatch >= 0) return exactMatch;

    const base = stripEffortDisplayName(displayName);
    if (base && base !== exact) {
      const baseMatch = groups.findIndex((group) =>
        group.models.some((entry) => normalizeDisplayName(entry) === base),
      );
      if (baseMatch >= 0) return baseMatch;
    }
  }

  const modelId = model?.id?.trim() ?? '';
  if (modelId) {
    const exactSlug = normalizeModelSlug(modelId);
    const baseSlug = stripEffortSlug(modelId);
    const slugMatch = groups.findIndex((group) =>
      group.models.some((entry) => {
        const entrySlug = normalizeModelSlug(entry);
        return entrySlug === exactSlug || (baseSlug.length > 0 && entrySlug === baseSlug);
      }),
    );
    if (slugMatch >= 0) return slugMatch;

    const lowerId = modelId.toLowerCase();
    if (lowerId.startsWith('gemini') || lowerId.includes('orchestrator')) {
      const geminiIndex = groups.findIndex((group) => group.id.toLowerCase() === 'gemini');
      if (geminiIndex >= 0) return geminiIndex;
    }
  }

  return 0;
}

function providerDisplayName(provider: AgentSubscriptionUsageDto['provider']) {
  if (provider === 'antigravity') return 'Antigravity';
  return provider;
}

/** When a window resets: by default how long from now (days and hours, or
    hours and minutes within a day); `absolute` gives the date and time. */
export function resetLabel(
  value: string | null,
  absolute = false,
  now = Date.now(),
  usedPercent?: number,
) {
  if (!value) {
    return usedPercent === 0
      ? translate("chat.resetNotStarted")
      : translate("chat.resetTimeUnavailable");
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return usedPercent === 0
      ? translate("chat.resetNotStarted")
      : translate("chat.resetTimeUnavailable");
  }
  if (absolute) return translate("chat.resets", { value1: date.toLocaleString(getLocale()) });
  const minutes = Math.max(0, Math.ceil((date.getTime() - now) / 60_000));
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
  if (days > 0) return translate("chat.resetsInDays", { days, hours });
  if (hours > 0) return translate("chat.resetsInHours", { hours, minutes: rest });
  return translate("chat.resetsInMinutes", { minutes: rest });
}

/** Order grouped subscription usage with the thread's active model group first.
    Returns null for ungrouped providers (Codex, Claude, Grok, older Supervisors). */
export function selectSubscriptionUsageGroups(
  usage?: AgentSubscriptionUsageDto | null,
  model?: SubscriptionUsageModel | null,
  now = Date.now(),
): SubscriptionUsageGroupSection[] | null {
  if (!usage || usage.authKind !== 'subscription') return null;
  const activeWindows = usage.windows.filter((window) => isActiveWindow(window, now));
  if (!activeWindows.length) return null;

  const hasGroups = Boolean(usage.groups?.length) || activeWindows.some((window) => Boolean(window.group));
  if (!hasGroups) return null;

  const buckets = new Map<string, { id: string; label: string; models: string[]; windows: AgentSubscriptionUsageWindowDto[] }>();
  for (const group of usage.groups ?? []) {
    buckets.set(group.id, {
      id: group.id,
      label: group.label,
      models: group.models,
      windows: [],
    });
  }
  for (const window of activeWindows) {
    if (!window.group) continue;
    let bucket = buckets.get(window.group);
    if (!bucket) {
      bucket = {
        id: window.group,
        label: window.groupLabel ?? window.group,
        models: [],
        windows: [],
      };
      buckets.set(window.group, bucket);
    }
    bucket.windows.push(window);
  }

  const populated = Array.from(buckets.values()).filter((group) => group.windows.length > 0);
  if (!populated.length) return null;

  const activeIndex = pickActiveGroupIndex(populated, model);
  const active = populated[activeIndex]!;
  return [
    { ...active, active: true },
    ...populated
      .filter((_, index) => index !== activeIndex)
      .map((group) => ({ ...group, active: false })),
  ];
}

/** The (at most two) usage windows the composer badge shows. */
export function visibleSubscriptionWindows(
  usage?: AgentSubscriptionUsageDto | null,
  model?: SubscriptionUsageModel | null,
  now = Date.now(),
) {
  if (!usage || usage.authKind !== 'subscription') return [];
  const groups = selectSubscriptionUsageGroups(usage, model, now);
  if (groups?.length) return groups[0]!.windows.slice(0, 2);
  return usage.windows.filter((window) => isActiveWindow(window, now)).slice(0, 2);
}

export function ComposerSubscriptionUsage({
  usage,
  model,
}: {
  usage?: AgentSubscriptionUsageDto | null;
  model?: SubscriptionUsageModel | null;
}) {
  useI18n();
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  // Reset times read as "in 2 days 5 hours"; a tap on one shows the date instead.
  const [absoluteReset, setAbsoluteReset] = useState(false);
  const open = detailsVisible || hovered || keyboardFocused;
  const now = useVisibleClock(open, 60_000);
  const detailsId = useId();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => { setDetailsVisible(false); setHovered(false); setKeyboardFocused(false); };
    const outside = (event: PointerEvent) => { if (!ref.current?.parentElement?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside);document.addEventListener('keydown', escape);
    return () => {document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[open]);

  const groups = selectSubscriptionUsageGroups(usage, model);
  const windows = groups ? groups[0]!.windows.slice(0, 2) : visibleSubscriptionWindows(usage, model);
  if (!usage || !windows.length) return null;
  const activeGroup = groups?.[0] ?? null;
  const providerName = providerDisplayName(usage.provider);
  const subject = activeGroup ? `${providerName} · ${activeGroup.label}` : providerName;
  const description = windows
    .map((window) => {
      const remaining = Math.max(0, Math.round(100 - window.usedPercent));
      return `${window.label}: ${translate("chat.remainingPercentage", { value1: remaining })}, ${resetLabel(window.resetsAt, false, now, window.usedPercent)}`;
    })
    .join(translate("chat.listSeparator"));
  const observed = new Date(usage.observedAt);
  const updated = Number.isNaN(observed.getTime()) ? translate("chat.updateTimeUnavailable") : translate("chat.updated", { value1: observed.toLocaleString(getLocale()) });
  const freshness = `${usage.stale ? translate("chat.lastKnown") : ''}${updated}`;

  const renderDetailWindow = (window: AgentSubscriptionUsageWindowDto) => (
    <div key={window.id} className="thread-subscription-usage-detail-window">
      <div className="thread-subscription-usage-detail-heading">
        <span>{window.label}</span>
        <strong>{translate("chat.remainingPercentage", { value1: Math.max(0, Math.round(100 - window.usedPercent)) })}</strong>
      </div>
      {window.resetsAt ? (
        <button
          type="button"
          className="thread-subscription-usage-detail-reset"
          aria-pressed={absoluteReset}
          title={resetLabel(window.resetsAt, !absoluteReset, now, window.usedPercent)}
          onClick={() => setAbsoluteReset((value) => !value)}
        >
          {resetLabel(window.resetsAt, absoluteReset, now, window.usedPercent)}
        </button>
      ) : (
        <div className="thread-subscription-usage-detail-reset" data-static="true">
          {resetLabel(window.resetsAt, absoluteReset, now, window.usedPercent)}
        </div>
      )}
    </div>
  );

  return (
    <>
    <button
      ref={ref}
      type="button"
      className="thread-subscription-usage"
      data-usage-stale={usage.stale ? 'true' : undefined}
      aria-label={translate("chat.subscriptionUsage", { value1: subject, value2: description, value3: freshness })}
      data-composer-menu-trigger="true"
      aria-describedby={open ? detailsId : undefined}
      aria-expanded={open}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => setKeyboardFocused(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => setKeyboardFocused(false)}
      onClick={() => { setHovered(false); setKeyboardFocused(false); setDetailsVisible((current) => !current); }}
    >
      {windows.map((window) => {
        const remaining = Math.max(0, Math.min(100, 100 - window.usedPercent));
        const hue = Math.round(18 + (remaining / 100) * 190);
        return (
          <span key={window.id} className="thread-subscription-usage-window inline-flex items-center gap-0.5">
            <span className="font-normal tracking-[-0.01em]">{window.label}</span>
            <span
              data-subscription-window-track="true"
              className="h-0.5 w-6 overflow-hidden rounded-full bg-stone-600/55 sm:w-9"
            >
              <span
                className="block h-full rounded-full transition-[width] duration-500 ease-out"
                style={{
                  width: `${remaining}%`,
                  backgroundImage: `linear-gradient(90deg, oklch(68% 0.17 ${hue}), oklch(82% 0.13 ${Math.min(hue + 18, 235)}))`,
                }}
              />
            </span>
          </span>
        );
      })}
      {usage.stale ? <span aria-hidden="true">~</span> : null}
    </button>
    {open ? (
      <ComposerMenuSurface id={detailsId} role="group" aria-label={translate("chat.subscriptionUsageDetails")} align="end" anchorSelector=".thread-graph-composer-shell" className="thread-subscription-usage-details">
        {groups ? (
          groups.map((group) => (
            <section
              key={group.id}
              className="thread-subscription-usage-detail-group"
              data-usage-group-active={group.active ? 'true' : 'false'}
            >
              <div className="thread-subscription-usage-detail-group-heading">
                {group.label}
              </div>
              {group.windows.map(renderDetailWindow)}
            </section>
          ))
        ) : (
          windows.map(renderDetailWindow)
        )}
        <div className="thread-subscription-usage-detail-freshness">{freshness}</div>
      </ComposerMenuSurface>
    ) : null}
    </>
  );
}
