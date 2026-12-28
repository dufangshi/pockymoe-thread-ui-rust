import { ChevronDown, ListChecks } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { translate, useI18n } from '../../i18n';
import { GraphChatPlanSteps, normalizeGraphChatPlanStepStatus, type GraphChatLivePlan } from '../graph-chat/GraphChatTurnBody';

/** How far a plan is and what it is doing: the step in progress, else the next
    one. Null when there is nothing left to follow. */
export function planProgress(plan: GraphChatLivePlan['plan']) {
  const steps = plan.map((step) => ({ text: step.step, status: normalizeGraphChatPlanStepStatus(step.status) }));
  const done = steps.filter((step) => step.status === 'completed').length;
  if (!steps.length || done === steps.length) return null;
  const now = steps.find((step) => step.status === 'in_progress') ?? steps.find((step) => step.status !== 'completed' && step.status !== 'failed');
  return { done, total: steps.length, now: now?.text ?? '' };
}

/** The running turn's plan as one chip: "2/4" and the step in progress. Pressed,
    the steps open inside it, so the conversation moves up and nothing is covered
    (docs/ui-principles.md §5, §12). */
export function ComposerPlanChip({ livePlan }: { livePlan: GraphChatLivePlan }) {
  useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  // Another turn's plan starts folded again.
  useEffect(() => setOpen(false), [livePlan.turnId]);
  const progress = planProgress(livePlan.plan);
  if (!progress) return null;
  const { done, total, now } = progress;
  return (
    <div className="composer-plan-chip thread-goal-compose-card composer-mode-chip relative z-20 min-w-0 rounded-2xl border text-xs shadow-sm" data-mode="steps" data-open={open || undefined}>
      <button type="button" className="composer-plan-chip-head" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={translate('chat.planChipLabel', { done, total, step: now })} onClick={() => setOpen((value) => !value)}>
        <ListChecks aria-hidden="true" className="composer-plan-chip-icon" />
        <span className="composer-plan-chip-count">{done}/{total}</span>
        <span className="composer-mode-chip-detail min-w-0 flex-1 truncate">{open ? translate('chat.logPlan') : now}</span>
        <ChevronDown aria-hidden="true" className="composer-plan-chip-chevron" />
      </button>
      {open ? <div className="composer-plan-chip-steps"><GraphChatPlanSteps livePlan={livePlan} id={id} /></div> : null}
    </div>
  );
}
