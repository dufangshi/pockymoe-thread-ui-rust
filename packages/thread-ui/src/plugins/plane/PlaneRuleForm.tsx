import { useId, useState, type ReactNode } from 'react';
import { useI18n, type TranslationKey } from '../../i18n';
import { Select } from '../../components/Select';
import {
  BODY_FIELDS,
  EVENTS,
  FREE_TEXT_FIELDS,
  KINDS,
  LEGACY_TRIGGERS,
  ORIGINS,
  PRIORITIES,
  SLACK_BODY_FIELDS,
  SLACK_FREE_TEXT_FIELDS,
  STATE_GROUPS,
  TRIGGERS,
  isSlackRule,
  ruleProblems,
  switchKind,
  splitList,
  type PlaneEvent,
  type PlaneRule,
  type RuleProblem,
} from './planeRules';

type ListKey = 'fields' | 'labelsAdded' | 'assigneesAdded' | 'projects' | 'labelsAny' | 'labelsAll' | 'labelsNone' | 'assignees' | 'creators' | 'excludeActors' | 'slackChannels';
type TextKey = 'name' | 'title' | 'description' | 'comment' | 'thread' | 'subject' | 'body';

/**
 * Edits one rule in place. "Done" accepts the rule only when it passes the same
 * checks the device makes; after a first attempt each problem is a short line
 * under its field (the form-validation exception in ui-principles §11).
 */
export function PlaneRuleForm({ initial, others, onDone, onCancel }: {
  initial: PlaneRule;
  others: string[];
  onDone: (rule: PlaneRule) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const scope = useId();
  const [rule, setRule] = useState(initial);
  // Lists are edited as text and parsed on each change, so commas can be typed.
  const [lists, setLists] = useState<Record<ListKey, string>>(() => {
    const out = {} as Record<ListKey, string>;
    for (const key of ['fields', 'labelsAdded', 'assigneesAdded', 'projects', 'labelsAny', 'labelsAll', 'labelsNone', 'assignees', 'creators', 'excludeActors', 'slackChannels'] as ListKey[])
      out[key] = initial[key].join(', ');
    return out;
  });
  const [touched, setTouched] = useState(false);
  const problems = ruleProblems(rule, others);
  const problemsFor = (field: string) => problems.filter(p => p.field === field);
  const update = (patch: Partial<PlaneRule>) => setRule(current => ({ ...current, ...patch }));
  const toggle = <T extends string>(list: T[], value: T): T[] => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

  const problemLines = (field: string) => {
    const list = problemsFor(field);
    if (!list.length || !touched) return null;
    return list.map((p: RuleProblem, i) => (
      <p key={i} id={`${scope}-${field}-problem`} className="plane-rule-problem" role="alert">{t(p.key, p.values)}</p>
    ));
  };

  const field = (key: TextKey, label: TranslationKey, control: ReactNode, hint?: string) => (
    <div className="plugin-settings-field">
      <label htmlFor={`${scope}-${key}`}>{t(label)}</label>
      {control}
      {hint && <p id={`${scope}-${key}-hint`}>{hint}</p>}
      {problemLines(key)}
    </div>
  );
  const input = (key: TextKey, extra: { placeholder?: string; mono?: boolean } = {}) => (
    <input
      id={`${scope}-${key}`}
      value={rule[key]}
      spellCheck={false}
      autoComplete="off"
      placeholder={extra.placeholder}
      className={extra.mono ? 'plane-mono' : undefined}
      aria-invalid={touched && problemsFor(key).length ? true : undefined}
      onChange={event => update({ [key]: event.target.value } as Partial<PlaneRule>)}
    />
  );
  const list = (key: ListKey, label: TranslationKey, placeholder: string, hint?: string) => (
    <div className="plugin-settings-field">
      <label htmlFor={`${scope}-${key}`}>{t(label)}</label>
      <input
        id={`${scope}-${key}`}
        value={lists[key]}
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        onChange={event => {
          const value = event.target.value;
          setLists(current => ({ ...current, [key]: value }));
          update({ [key]: splitList(value) } as Partial<PlaneRule>);
        }}
      />
      {hint && <p>{hint}</p>}
      {problemLines(key)}
    </div>
  );
  const checks = <T extends string>(legend: TranslationKey, values: readonly T[], selected: T[], onChange: (next: T[]) => void, label: (v: T) => string, field?: string) => (
    <fieldset className="plugin-settings-field plane-checks">
      <legend>{t(legend)}</legend>
      <div className="plane-check-row">
        {values.map(value => (
          <label key={value} className="plugin-settings-checkbox">
            <input type="checkbox" checked={selected.includes(value)} onChange={() => onChange(toggle(selected, value))} />
            <span>{label(value)}</span>
          </label>
        ))}
      </div>
      {field ? problemLines(field) : null}
    </fieldset>
  );

  const slack = isSlackRule(rule);
  const bodyFields = slack ? SLACK_BODY_FIELDS : BODY_FIELDS;
  const freeFields = slack ? SLACK_FREE_TEXT_FIELDS : FREE_TEXT_FIELDS;

  return (
    <div className="plane-rule-form" role="group" aria-label={t(initial.name ? 'plane.rule.editTitle' : 'plane.rule.addTitle')}>
      <h4>{t(initial.name ? 'plane.rule.editTitle' : 'plane.rule.addTitle')}</h4>
      {field('name', 'plane.rule.name', input('name'), t('plane.rule.nameHint'))}
      <div className="plugin-settings-field">
        <label className="plugin-settings-checkbox">
          <input type="checkbox" checked={rule.enabled} onChange={event => update({ enabled: event.target.checked })} />
          <span>{t('plane.rule.enabled')}</span>
        </label>
      </div>
      <div className="plugin-settings-field">
        <span id={`${scope}-kind-of`}>{t('plane.rule.for')}</span>
        {/* Two choices: the host's segmented control (ui-principles §15). A Slack report rule takes no other event. */}
        <div role="radiogroup" aria-labelledby={`${scope}-kind-of`} className="product-segmented is-compact plane-segmented">
          {([false, true] as const).map(value => (
            <button key={String(value)} type="button" role="radio" aria-checked={slack === value} className="product-segment"
              onClick={() => { if (slack !== value) setRule(current => switchKind(current, value)); }}>
              {t(value ? 'plane.rule.forSlack' : 'plane.rule.forWorkItems')}
            </button>
          ))}
        </div>
        <p>{t(slack ? 'plane.rule.forSlackHint' : 'plane.rule.forWorkItemsHint')}</p>
      </div>
      {slack ? (
        <>
          <h5>{t('plane.rule.conditions')}</h5>
          <p className="plugin-settings-hint">{t('plane.rule.conditionsHint')}</p>
          {list('slackChannels', 'plane.rule.slackChannels', 'bugs, C0123ABCD', t('plane.rule.slackChannelsHint'))}
          {/* A saved rule may name revision 4 triggers or ones this form does not know (an open set, like origins); they stay visible so they can be unticked. */}
          {checks('plane.rule.triggers', [...TRIGGERS, ...rule.triggers.filter(v => !(TRIGGERS as readonly string[]).includes(v))], rule.triggers, triggers => update({ triggers }),
            v => ([...TRIGGERS, ...LEGACY_TRIGGERS] as readonly string[]).includes(v) ? t(`plane.trigger.${v}` as TranslationKey) : v, 'triggers')}
          <p className="plugin-settings-hint">{t('plane.rule.triggersHint')}</p>
          <div className="plugin-settings-field">
            <span id={`${scope}-private`}>{t('plane.rule.slackPrivate')}</span>
            <div role="radiogroup" aria-labelledby={`${scope}-private`} className="product-segmented is-compact plane-segmented">
              {([null, true, false] as const).map(value => (
                <button key={String(value)} type="button" role="radio" aria-checked={rule.slackPrivate === value} className="product-segment"
                  onClick={() => update({ slackPrivate: value })}>
                  {t(value === null ? 'plane.rule.slackPrivateAny' : value ? 'plane.rule.slackPrivateOnly' : 'plane.rule.slackPublicOnly')}
                </button>
              ))}
            </div>
            <p>{t('plane.rule.slackPrivateHint')}</p>
          </div>
        </>
      ) : <>
      {checks<PlaneEvent>('plane.rule.events', EVENTS, rule.events, events => update({ events }), v => t(`plane.event.${v}` as TranslationKey), 'events')}
      {rule.events.includes('updated') && (
        <div className="plane-rule-group">
          {list('fields', 'plane.rule.fields', 'labels, priority, state')}
          {list('labelsAdded', 'plane.rule.labelsAdded', 'agent')}
          {list('assigneesAdded', 'plane.rule.assigneesAdded', 'bot@example.com')}
        </div>
      )}
      {problemLines('updated')}
      <h5>{t('plane.rule.conditions')}</h5>
      <p className="plugin-settings-hint">{t('plane.rule.conditionsHint')}</p>
      {list('projects', 'plane.rule.projects', 'PROJ')}
      {list('labelsAny', 'plane.rule.labelsAny', 'bug, regression')}
      {list('labelsAll', 'plane.rule.labelsAll', '')}
      {list('labelsNone', 'plane.rule.labelsNone', 'wontfix')}
      {checks('plane.rule.priorities', PRIORITIES, rule.priorities, priorities => update({ priorities }), v => t(`plane.priority.${v}` as TranslationKey))}
      {checks('plane.rule.stateGroups', STATE_GROUPS, rule.stateGroups, stateGroups => update({ stateGroups }), v => t(`plane.stateGroup.${v}` as TranslationKey))}
      {list('assignees', 'plane.rule.assignees', 'grace@example.com')}
      {list('creators', 'plane.rule.creators', '')}
      {list('excludeActors', 'plane.rule.excludeActors', 'agent-bot@example.com')}
      {/* A saved rule may list origins this form does not know (FEED.md revision 3); they stay visible so they can be unticked. */}
      {checks('plane.rule.origins', [...ORIGINS, ...rule.origins.filter(o => !(ORIGINS as readonly string[]).includes(o))], rule.origins, origins => update({ origins }),
        v => ((ORIGINS as readonly string[]).includes(v) ? t(`plane.origin.${v}` as TranslationKey) : v), 'origins')}
      <p className="plugin-settings-hint">{t('plane.rule.originsHint')}</p>
      {field('title', 'plane.rule.title', input('title', { mono: true }), t('plane.rule.patternHint'))}
      {field('description', 'plane.rule.description', input('description', { mono: true }))}
      {field('comment', 'plane.rule.comment', input('comment', { mono: true }))}
      </>}
      <h5>{t('plane.rule.delivery')}</h5>
      {field('thread', 'plane.rule.thread', input('thread', { mono: true, placeholder: '00000000-0000-0000-0000-000000000000' }), t('plane.rule.threadHint'))}
      <div className="plugin-settings-field">
        <span id={`${scope}-mode`}>{t('plane.rule.mode')}</span>
        {/* The host's one segmented control for two or three choices (ui-principles §15). */}
        <div role="radiogroup" aria-labelledby={`${scope}-mode`} className="product-segmented is-compact plane-segmented">
          {(['inbox', 'task'] as const).map(mode => (
            <button key={mode} type="button" role="radio" aria-checked={rule.mode === mode} className="product-segment"
              onClick={() => update({ mode, kind: mode === 'task' ? 'task' : rule.kind === 'task' ? 'status' : rule.kind })}>
              {t(`plane.mode.${mode}`)}
            </button>
          ))}
        </div>
        <p>{t(rule.mode === 'task' ? 'plane.mode.taskHint' : 'plane.mode.inboxHint')}</p>
      </div>
      {rule.mode === 'inbox' && (
        <div className="plugin-settings-field">
          <label htmlFor={`${scope}-kind`}>{t('plane.rule.kind')}</label>
          <Select id={`${scope}-kind`} value={rule.kind} onValueChange={value => update({ kind: value as PlaneRule['kind'] })}>
            {KINDS.filter(kind => kind !== 'task').map(kind => <option key={kind} value={kind}>{t(`plane.kind.${kind}`)}</option>)}
          </Select>
        </div>
      )}
      {field('subject', 'plane.rule.subject', input('subject'), t('plane.rule.subjectHint', { fields: [...bodyFields, ...freeFields].map(f => `{${f}}`).join(' ') }))}
      {field('body', 'plane.rule.body', (
        <textarea id={`${scope}-body`} rows={3} value={rule.body} spellCheck={false}
          aria-invalid={touched && problemsFor('body').length ? true : undefined}
          onChange={event => update({ body: event.target.value })} />
      ), t(slack ? 'plane.rule.slackBodyHint' : 'plane.rule.bodyHint', { fields: bodyFields.map(f => `{${f}}`).join(' ') }))}
      <div className="plugin-settings-field">
        <label className="plugin-settings-checkbox">
          <input type="checkbox" checked={rule.once} onChange={event => update({ once: event.target.checked })} />
          <span>{t('plane.rule.once')}</span>
        </label>
        <p>{t('plane.rule.onceHint')}</p>
      </div>
      <div className="plugin-settings-actions plane-rule-actions">
        <button type="button" onClick={onCancel}>{t('plane.cancel')}</button>
        <button type="button" className="plugin-settings-save"
          onClick={() => { setTouched(true); if (!problems.length) onDone({ ...rule, name: rule.name.trim(), thread: rule.thread.trim() }); }}>
          {t('plane.rule.done')}
        </button>
        {touched && problems.length > 0 && <span className="plane-rule-problem" role="status">{t('plane.rule.fixProblems', { count: problems.length })}</span>}
      </div>
    </div>
  );
}
