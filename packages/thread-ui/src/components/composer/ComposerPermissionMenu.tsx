import { Check, ChevronDown, LockOpen } from 'lucide-react';
import { translate, useI18n } from '../../i18n';
import { InputGroupButton } from '../graph-ui/InputGroup';
import { appliesNextTurn, PERMISSION_LABEL, permissionHint, type PermissionMode } from '../permission/permissionMode';
import { PERMISSION_ICON } from './ComposerModeChip';
import { ComposerMenuSurface } from './ComposerMenuSurface';

const ICONS = { full: LockOpen, ...PERMISSION_ICON } as const;

/** Each choice with what it means for this agent. */
export function ComposerPermissionOptions({ value, agent, autoApproval = false, turnRunning = false, busy, menuItemClassName = '', role = 'menuitemradio', onChange, onKeep }: {
  value: PermissionMode;
  agent: string | null | undefined;
  /** The agent can review approvals itself (`offersAutoApproval`). */
  autoApproval?: boolean;
  turnRunning?: boolean;
  busy: boolean;
  menuItemClassName?: string;
  /** `radio` where the choices are a section of a larger window. */
  role?: 'menuitemradio' | 'radio';
  onChange: (mode: PermissionMode) => void;
  /** The mode in force was pressed. */
  onKeep?: () => void;
}) {
  useI18n();
  // Read-only can only be set through the API; it is listed while it is in force.
  const modes: PermissionMode[] = ['full', ...(autoApproval || value === 'auto' ? ['auto' as const] : []), 'ask', ...(value === 'read' ? ['read' as const] : [])];
  return modes.map((mode) => {
    const ModeIcon = ICONS[mode];
    return (
      <button key={mode} type="button" role={role} aria-checked={mode === value} disabled={busy}
        className={`${menuItemClassName} composer-permission-option`}
        onClick={() => { if (mode === value) onKeep?.(); else onChange(mode); }}>
        <ModeIcon data-icon="permission" aria-hidden="true" />
        <span><b>{translate(PERMISSION_LABEL[mode])}</b><small>{translate(permissionHint(mode, agent))}</small>
          {turnRunning && appliesNextTurn(value, mode, agent) ? <small>{translate('chat.modelSwitchNextTurn')}</small> : null}</span>
        {mode === value ? <Check data-icon="current" aria-hidden="true" /> : null}
      </button>
    );
  });
}

/** What the agent may do without asking, and changing it. */
export function ComposerPermissionMenu({ value, agent, autoApproval = false, turnRunning = false, open, busy, iconButtonClassName, menuClassName, menuItemClassName, showValue = false, onToggle, onClose, onChange }: {
  value: PermissionMode;
  /** The thread's agent: what "ask first" covers differs per agent. */
  agent: string | null | undefined;
  autoApproval?: boolean;
  turnRunning?: boolean;
  open: boolean;
  busy: boolean;
  iconButtonClassName: string;
  menuClassName: string;
  menuItemClassName: string;
  /** A form's button writes the mode beside the lock; the composer's key is the lock alone. */
  showValue?: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (mode: PermissionMode) => void;
}) {
  useI18n();
  const Icon = ICONS[value];
  const name = translate('chat.permissionKey', { value: translate(PERMISSION_LABEL[value]) });
  return (
    <div className="relative">
      <InputGroupButton type="button" variant="ghost" size="icon-xs" data-composer-menu-trigger="true" data-permission={value}
        aria-label={name} title={name} aria-haspopup="menu" aria-expanded={open} disabled={showValue && busy} onClick={onToggle}
        className={showValue ? iconButtonClassName : `${iconButtonClassName} h-9 w-9 rounded-full sm:h-8 sm:w-8`}>
        <Icon data-icon="permission" aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        {showValue ? <><span>{translate(PERMISSION_LABEL[value])}</span><ChevronDown data-icon="chevron-down" aria-hidden="true" /></> : null}
      </InputGroupButton>
      {open ? (
        <ComposerMenuSurface align="start" menu={{ onClose }} aria-label={translate('chat.permission')}
          className={`${menuClassName} composer-permission-menu rounded-2xl border bg-stone-900/72 shadow-2xl shadow-stone-950/20`}>
          <ComposerPermissionOptions value={value} agent={agent} autoApproval={autoApproval} turnRunning={turnRunning} busy={busy}
            menuItemClassName={menuItemClassName} onChange={onChange} onKeep={onClose} />
        </ComposerMenuSurface>
      ) : null}
    </div>
  );
}
