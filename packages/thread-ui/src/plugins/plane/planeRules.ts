/**
 * The Plane plugin's rules as the settings form edits them, and the same checks
 * the device makes before saving (Pockymoe docs/plane.md#rules,
 * crates/runtime/src/plugins/plane/rules.rs). The device stays authoritative:
 * a rule it rejects is reported on save.
 */
import type { TranslationKey } from '../../i18n';

export const EVENTS = ['created', 'updated', 'commented', 'commentEdited'] as const;
/** A Slack report or follow-up from the Plane-Slack bridge (FEED.md revisions 4 and 5); a rule takes it alone. */
export const SLACK_REPORT = 'slack.report';
/** The triggers of FEED.md revision 5. Like origins they are an open set: a saved rule may also name revision 4's `bug_tag`/`mention` or a later one. */
export const TRIGGERS = ['bug', 'feature', 'followup'] as const;
/** Revision 4 triggers the form still names when a saved rule has them. */
export const LEGACY_TRIGGERS = ['bug_tag', 'mention'] as const;
const CHANNEL = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'] as const;
export const STATE_GROUPS = ['backlog', 'unstarted', 'started', 'completed', 'cancelled', 'triage'] as const;
/** The origins the bridge documents; since FEED.md revision 3 a rule may list any origin token. */
export const ORIGINS = ['plane', 'slack', 'github'] as const;
const ORIGIN = /^[a-z][a-z0-9_-]{0,31}$/;
export const KINDS = ['status', 'result', 'question', 'task'] as const;
export const MAX_RULES = 50;
export const MAX_PATTERN = 500;
export const TEMPLATE_MAX = 4000;
export const DEFAULT_SUBJECT = 'Plane {identifier}: {event}';
export const DEFAULT_BODY = 'Plane work item {identifier} matched rule "{rule}" ({event}). Link: {url}';
export const BODY_FIELDS = ['identifier', 'url', 'project', 'priority', 'stateGroup', 'event', 'rule', 'workItemId', 'changedFields', 'origin'];
export const FREE_TEXT_FIELDS = ['title', 'state', 'labels', 'assignees', 'actor', 'projectName'];
export const DEFAULT_SLACK_SUBJECT = 'Slack report in #{channelName} ({trigger})';
export const DEFAULT_SLACK_BODY = 'New Slack report {ref} matched rule "{rule}". Message: {permalink}';
export const SLACK_BODY_FIELDS = ['ref', 'channel', 'channelName', 'trigger', 'permalink', 'event', 'rule', 'origin'];
export const SLACK_FREE_TEXT_FIELDS = ['reporter'];

export type PlaneEvent = (typeof EVENTS)[number] | typeof SLACK_REPORT;
export const isSlackRule = (rule: Pick<PlaneRule, 'events'>) => rule.events.includes(SLACK_REPORT);

export interface PlaneRule {
  name: string;
  enabled: boolean;
  events: PlaneEvent[];
  fields: string[];
  labelsAdded: string[];
  assigneesAdded: string[];
  projects: string[];
  labelsAny: string[];
  labelsAll: string[];
  labelsNone: string[];
  priorities: string[];
  stateGroups: string[];
  assignees: string[];
  creators: string[];
  excludeActors: string[];
  origins: string[];
  slackChannels: string[];
  triggers: string[];
  /** Only private (true) or public (false) channels; null: either. */
  slackPrivate: boolean | null;
  title: string;
  description: string;
  comment: string;
  thread: string;
  mode: 'inbox' | 'task';
  kind: (typeof KINDS)[number];
  subject: string;
  body: string;
  once: boolean;
}

export function emptyRule(): PlaneRule {
  return {
    name: '', enabled: true, events: ['created'], fields: [], labelsAdded: [], assigneesAdded: [],
    projects: [], labelsAny: [], labelsAll: [], labelsNone: [], priorities: [], stateGroups: [],
    assignees: [], creators: [], excludeActors: [], origins: [], slackChannels: [], triggers: [], slackPrivate: null, title: '', description: '', comment: '',
    thread: '', mode: 'inbox', kind: 'status', subject: DEFAULT_SUBJECT, body: DEFAULT_BODY, once: false,
  };
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The rule for the other kind of event: its defaults, without the other kind's conditions. */
export function switchKind(rule: PlaneRule, slack: boolean): PlaneRule {
  const [subject, body] = slack ? [DEFAULT_SUBJECT, DEFAULT_BODY] : [DEFAULT_SLACK_SUBJECT, DEFAULT_SLACK_BODY];
  const [nextSubject, nextBody] = slack ? [DEFAULT_SLACK_SUBJECT, DEFAULT_SLACK_BODY] : [DEFAULT_SUBJECT, DEFAULT_BODY];
  return {
    ...rule,
    events: slack ? [SLACK_REPORT] : ['created'],
    subject: rule.subject === subject ? nextSubject : rule.subject,
    body: rule.body === body ? nextBody : rule.body,
  };
}

/** A saved rule (JSON) as the form edits it. */
export function fromJson(raw: unknown): PlaneRule {
  const r = obj(raw);
  const updated = obj(r.updated);
  const match = obj(r.match);
  const labels = Array.isArray(match.labels) ? { any: match.labels } : obj(match.labels);
  const deliver = obj(r.deliver);
  const mode = deliver.mode === 'task' ? 'task' : 'inbox';
  const kind = KINDS.includes(deliver.kind as never) ? (deliver.kind as PlaneRule['kind']) : mode === 'task' ? 'task' : 'status';
  const events = strings(r.events).filter((e): e is PlaneEvent => EVENTS.includes(e as never) || e === SLACK_REPORT);
  const slack = events.includes(SLACK_REPORT);
  return {
    name: text(r.name),
    enabled: r.enabled !== false,
    events,
    fields: strings(updated.fields),
    labelsAdded: strings(updated.labelsAdded),
    assigneesAdded: strings(updated.assigneesAdded),
    projects: strings(match.projects),
    labelsAny: strings(labels.any),
    labelsAll: strings(labels.all),
    labelsNone: strings(labels.none),
    priorities: strings(match.priorities),
    stateGroups: strings(match.stateGroups),
    assignees: strings(match.assignees),
    creators: strings(match.creators),
    excludeActors: strings(match.excludeActors),
    origins: strings(match.origins).map(o => o.trim().toLowerCase()),
    slackChannels: strings(match.slackChannels),
    triggers: strings(match.triggers).map(t => t.trim().toLowerCase()),
    slackPrivate: typeof match.slackPrivate === 'boolean' ? match.slackPrivate : null,
    title: text(match.title),
    description: text(match.description),
    comment: text(match.comment),
    thread: text(deliver.thread),
    mode,
    kind,
    subject: text(deliver.subject, slack ? DEFAULT_SLACK_SUBJECT : DEFAULT_SUBJECT),
    body: text(deliver.body, slack ? DEFAULT_SLACK_BODY : DEFAULT_BODY),
    once: deliver.once === true,
  };
}

/** The rule as saved: empty conditions are left out. */
export function toJson(rule: PlaneRule): Record<string, unknown> {
  const put = (target: Record<string, unknown>, key: string, value: string[] | string) => {
    if (Array.isArray(value) ? value.length : value) target[key] = value;
  };
  const slack = isSlackRule(rule);
  const updated: Record<string, unknown> = {};
  if (!slack && rule.events.includes('updated')) {
    put(updated, 'fields', rule.fields);
    put(updated, 'labelsAdded', rule.labelsAdded);
    put(updated, 'assigneesAdded', rule.assigneesAdded);
  }
  const labels: Record<string, unknown> = {};
  put(labels, 'any', rule.labelsAny);
  put(labels, 'all', rule.labelsAll);
  put(labels, 'none', rule.labelsNone);
  const match: Record<string, unknown> = {};
  if (slack) {
    // A Slack report rule has only the Slack conditions (the device rejects the others).
    put(match, 'slackChannels', rule.slackChannels);
    put(match, 'triggers', rule.triggers);
    if (rule.slackPrivate !== null) match.slackPrivate = rule.slackPrivate;
  } else {
    put(match, 'projects', rule.projects);
    if (Object.keys(labels).length) match.labels = labels;
    for (const key of ['priorities', 'stateGroups', 'assignees', 'creators', 'excludeActors', 'origins', 'title', 'description', 'comment'] as const)
      put(match, key, rule[key]);
  }
  const deliver: Record<string, unknown> = { thread: rule.thread.trim(), mode: rule.mode };
  if (rule.mode !== 'task') deliver.kind = rule.kind;
  if (rule.subject !== (slack ? DEFAULT_SLACK_SUBJECT : DEFAULT_SUBJECT)) deliver.subject = rule.subject;
  if (rule.body !== (slack ? DEFAULT_SLACK_BODY : DEFAULT_BODY)) deliver.body = rule.body;
  if (rule.once) deliver.once = true;
  const out: Record<string, unknown> = { name: rule.name.trim(), enabled: rule.enabled, events: rule.events };
  if (Object.keys(updated).length) out.updated = updated;
  out.match = match;
  out.deliver = deliver;
  return out;
}

/** "a, b ,c" → ["a", "b", "c"]. */
export function splitList(value: string): string[] {
  return value.split(/[,\n]/).map(v => v.trim()).filter(Boolean);
}

export interface RuleProblem {
  field: string;
  key: TranslationKey;
  values?: Record<string, string | number>;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9 _.:-]{0,63}$/;
const THREAD = /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,199}$/;
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

export function templateProblems(template: string, subject: boolean, field: string, slack = false): RuleProblem[] {
  const problems: RuleProblem[] = [];
  if ([...template].length > TEMPLATE_MAX) problems.push({ field, key: 'plane.error.templateLong', values: { max: TEMPLATE_MAX } });
  const [body, free] = slack ? [SLACK_BODY_FIELDS, SLACK_FREE_TEXT_FIELDS] : [BODY_FIELDS, FREE_TEXT_FIELDS];
  const allowed = subject ? [...body, ...free] : body;
  for (const [, name] of template.matchAll(PLACEHOLDER)) {
    if (allowed.includes(name!)) continue;
    problems.push(free.includes(name!) && !subject
      ? { field, key: 'plane.error.freeTextInBody', values: { name: `{${name!}}` } }
      : { field, key: 'plane.error.unknownPlaceholder', values: { name: `{${name!}}` } });
  }
  return problems;
}

function patternProblem(pattern: string, field: string): RuleProblem | null {
  if (!pattern) return null;
  if ([...pattern].length > MAX_PATTERN) return { field, key: 'plane.error.patternLong', values: { max: MAX_PATTERN } };
  try {
    new RegExp(pattern, 'i');
    return null;
  } catch {
    return { field, key: 'plane.error.pattern' };
  }
}

/** Problems with one rule; `others` are the other rules' names. */
export function ruleProblems(rule: PlaneRule, others: string[]): RuleProblem[] {
  const problems: RuleProblem[] = [];
  const name = rule.name.trim();
  if (!NAME.test(name)) problems.push({ field: 'name', key: 'plane.error.name' });
  else if (others.some(other => other.trim().toLowerCase() === name.toLowerCase())) problems.push({ field: 'name', key: 'plane.error.duplicate' });
  const slack = isSlackRule(rule);
  if (!rule.events.length) problems.push({ field: 'events', key: 'plane.error.events' });
  if (slack && rule.events.length > 1) problems.push({ field: 'events', key: 'plane.error.slackAlone' });
  if (!slack && !rule.events.includes('updated') && (rule.fields.length || rule.labelsAdded.length || rule.assigneesAdded.length))
    problems.push({ field: 'updated', key: 'plane.error.updatedNeedsEvent' });
  if (slack && rule.slackChannels.some(c => !CHANNEL.test(c.trim().replace(/^#/, '')))) problems.push({ field: 'slackChannels', key: 'plane.error.channel' });
  if (slack && rule.triggers.some(t => !ORIGIN.test(t))) problems.push({ field: 'triggers', key: 'plane.error.trigger' });
  for (const field of slack ? [] : (['title', 'description', 'comment'] as const)) {
    const problem = patternProblem(rule[field], field);
    if (problem) problems.push(problem);
  }
  if (!slack && rule.origins.some(origin => !ORIGIN.test(origin))) problems.push({ field: 'origins', key: 'plane.error.origin' });
  if (!THREAD.test(rule.thread.trim())) problems.push({ field: 'thread', key: 'plane.error.thread' });
  if (rule.mode === 'task' && rule.kind !== 'task') problems.push({ field: 'kind', key: 'plane.error.taskKind' });
  problems.push(...templateProblems(rule.subject, true, 'subject', slack), ...templateProblems(rule.body, false, 'body', slack));
  return problems;
}

/** Problems with a whole rule list, by rule index. */
export function rulesProblems(rules: PlaneRule[]): Map<number, RuleProblem[]> {
  const out = new Map<number, RuleProblem[]>();
  rules.forEach((rule, index) => {
    const others = rules.filter((_, i) => i < index).map(r => r.name);
    const problems = ruleProblems(rule, others);
    if (problems.length) out.set(index, problems);
  });
  return out;
}
