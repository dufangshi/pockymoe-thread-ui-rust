import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModelOptionDto, ReasoningEffortDto, UpdateThreadSettingsInput } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import type { PermissionMode } from '../permission/permissionMode';
import { ComposerPermissionMenu } from './ComposerPermissionMenu';
import { formatReasoningEffortLabel, reasoningEffortColor } from './composerUtils';
import { ComposerModelPicker } from './modelPicker/ComposerModelPicker';
import type { ModelFacts } from './modelPicker/modelPickerLogic';

/* The composer's model picker and permission menu as buttons in a form's row of
   options (the new-thread window, docs/ui-principles.md §4): the same menus, a
   button that writes its value. `.option-chip` is the look; the shared Select
   takes it too. */

/** Opens one menu; a tap outside and Esc close it, and Esc does not also close the window. */
function useChipMenu() {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const inside = event.composedPath().some((node) => node instanceof HTMLElement
        && (node === host.current || node.dataset.composerMenuSurface === 'true'));
      if (!inside) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      host.current?.querySelector<HTMLElement>('[data-composer-menu-trigger="true"]')?.focus({ preventScroll: true });
      setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  return { open, host, toggle: () => setOpen((current) => !current), close: () => setOpen(false) };
}

/** The model and its effort in one button that opens the composer's model picker. */
export function ModelChip({ model, models, effort, facts, disabled = false, placeholder, onChange }: {
  model: string | null | undefined;
  models: ModelOptionDto[];
  effort: ReasoningEffortDto | null | undefined;
  facts?: ((model: ModelOptionDto) => ModelFacts | null) | undefined;
  disabled?: boolean;
  /** Shown while there is no model to pick (still loading, or none). */
  placeholder: string;
  onChange: (input: UpdateThreadSettingsInput) => void;
}) {
  useI18n();
  const menu = useChipMenu();
  const selected = models.find((entry) => entry.model === model) ?? null;
  const efforts = selected?.supportedReasoningEfforts ?? [];
  const name = selected ? selected.displayName || selected.model : placeholder;
  const effortLabel = selected && efforts.length ? formatReasoningEffortLabel(effort) : null;
  const label = effortLabel ? translate('chat.modelAndEffort', { value1: name, value2: effortLabel }) : `${translate('chat.model')}: ${name}`;
  const title = effortLabel ? `${name} · ${effortLabel}` : name;
  return (
    <div ref={menu.host} className="thread-ui-shell option-chip-menu">
      <button type="button" className="option-chip" data-composer-menu-trigger="true" data-testid="model-chip"
        aria-label={label} title={title} aria-haspopup="menu" aria-expanded={menu.open}
        disabled={disabled || !selected} onClick={menu.toggle}>
        <span className="option-chip-text">{name}</span>
        {effortLabel ? (
          <span className="option-chip-effort" style={{ '--effort-color': reasoningEffortColor(effort) } as CSSProperties}>{effortLabel}</span>
        ) : null}
        <ChevronDown data-icon="chevron-down" aria-hidden="true" />
      </button>
      {menu.open && !disabled ? (
        <ComposerModelPicker model={model} modelOptions={models} reasoningEffort={effort} supportedEfforts={efforts}
          running={false} liveModelSwitch={false} modelDisabled={false} effortDisabled={false}
          source={facts ? { facts } : undefined} onUpdateSettings={onChange} onClose={menu.close} />
      ) : null}
    </div>
  );
}

/** What the agent may do without asking, chosen before the thread exists. */
export function PermissionChip({ value, agent, autoApproval = false, disabled = false, onChange }: {
  value: PermissionMode;
  agent: string | null | undefined;
  autoApproval?: boolean;
  disabled?: boolean;
  onChange: (mode: PermissionMode) => void;
}) {
  const menu = useChipMenu();
  return (
    <div ref={menu.host} className="thread-ui-shell option-chip-menu">
      <ComposerPermissionMenu value={value} agent={agent} autoApproval={autoApproval} open={menu.open} busy={disabled} showValue
        iconButtonClassName="option-chip" menuClassName="thread-graph-composer-menu" menuItemClassName="thread-graph-composer-menu-item"
        onToggle={menu.toggle} onClose={menu.close}
        onChange={(mode) => { onChange(mode); menu.close(); }} />
    </div>
  );
}
