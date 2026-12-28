// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ComposerPlanChip, planProgress } from './ComposerPlanChip';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const plan = (...statuses: string[]) => statuses.map((status, index) => ({ step: `Step ${index + 1}`, status }));
const show = (turnId: string, ...statuses: string[]) => act(() => root.render(<ComposerPlanChip livePlan={{ turnId, explanation: null, plan: plan(...statuses) }} />));
const head = () => host.querySelector<HTMLButtonElement>('.composer-plan-chip-head');

it('counts what is done and names the step in progress, else the next one', () => {
  expect(planProgress(plan('completed', 'in_progress', 'pending'))).toEqual({ done: 1, total: 3, now: 'Step 2' });
  expect(planProgress(plan('completed', 'inProgress', 'pending'))?.now).toBe('Step 2');
  expect(planProgress(plan('completed', 'pending', 'pending'))?.now).toBe('Step 2');
  expect(planProgress(plan('completed', 'completed'))).toBeNull();
  expect(planProgress([])).toBeNull();
});

it('opens the steps in place, folds them for another turn, and leaves when all is done', () => {
  show('t1', 'completed', 'in_progress', 'pending');
  expect(head()?.textContent).toContain('1/3');
  expect(head()?.textContent).toContain('Step 2');
  expect(host.querySelectorAll('li')).toHaveLength(0);
  act(() => head()!.click());
  expect(head()?.getAttribute('aria-expanded')).toBe('true');
  expect(document.getElementById(head()!.getAttribute('aria-controls')!)?.querySelectorAll('li')).toHaveLength(3);
  show('t1', 'completed', 'completed', 'in_progress');
  expect(host.querySelectorAll('li')).toHaveLength(3);
  show('t2', 'in_progress', 'pending');
  expect(host.querySelectorAll('li')).toHaveLength(0);
  show('t2', 'completed', 'completed');
  expect(host.textContent).toBe('');
});
