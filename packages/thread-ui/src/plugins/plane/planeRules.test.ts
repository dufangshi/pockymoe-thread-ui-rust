import { describe, expect, it } from 'vitest';
import { DEFAULT_SLACK_SUBJECT, emptyRule, fromJson, ruleProblems, rulesProblems, splitList, switchKind, toJson, type PlaneRule } from './planeRules';
import { dryRunInput } from './PlaneDryRun';

const THREAD = '11111111-2222-3333-4444-555555555555';
const rule = (patch: Partial<PlaneRule> = {}): PlaneRule => ({ ...emptyRule(), name: 'bugs', thread: THREAD, ...patch });
const keys = (r: PlaneRule, others: string[] = []) => ruleProblems(r, others).map(p => `${p.field}:${p.key}`);

describe('rule checks mirror the device', () => {
  it('accepts a plain rule', () => {
    expect(keys(rule())).toEqual([]);
  });

  it('reports each invalid field', () => {
    expect(keys(rule({ name: '' }))).toContain('name:plane.error.name');
    expect(keys(rule({ name: '-starts with a dash' }))).toContain('name:plane.error.name');
    expect(keys(rule({ name: 'x'.repeat(65) }))).toContain('name:plane.error.name');
    expect(keys(rule({ name: 'Bugs' }), ['bugs'])).toContain('name:plane.error.duplicate');
    expect(keys(rule({ events: [] }))).toContain('events:plane.error.events');
    expect(keys(rule({ events: ['created'], labelsAdded: ['agent'] }))).toContain('updated:plane.error.updatedNeedsEvent');
    expect(keys(rule({ title: '(unclosed' }))).toContain('title:plane.error.pattern');
    expect(keys(rule({ comment: 'x'.repeat(501) }))).toContain('comment:plane.error.patternLong');
    expect(keys(rule({ thread: '' }))).toContain('thread:plane.error.thread');
    expect(keys(rule({ mode: 'task', kind: 'status' }))).toContain('kind:plane.error.taskKind');
  });

  it('allows free-text placeholders in the subject only', () => {
    expect(keys(rule({ subject: '{identifier} {title} {labels}' }))).toEqual([]);
    expect(keys(rule({ body: 'Fix {title}' }))).toEqual(['body:plane.error.freeTextInBody']);
    expect(keys(rule({ subject: '{nope}' }))).toEqual(['subject:plane.error.unknownPlaceholder']);
    // Text in braces that is not a placeholder name passes through.
    expect(keys(rule({ body: 'JSON like {"a": 1} and {identifier}' }))).toEqual([]);
    expect(keys(rule({ body: 'x'.repeat(4001) }))).toContain('body:plane.error.templateLong');
  });

  it('accepts any origin token, not only the known ones (FEED.md revision 3)', () => {
    expect(keys(rule({ origins: ['plane', 'slack', 'github', 'jira_sync'] }))).toEqual([]);
    expect(keys(rule({ origins: ['GitHub app'] }))).toEqual(['origins:plane.error.origin']);
    expect(keys(rule({ origins: ['x'.repeat(33)] }))).toEqual(['origins:plane.error.origin']);
    expect(fromJson({ match: { origins: ['GitHub'] } }).origins).toEqual(['github']);
    expect(toJson(rule({ origins: ['github', 'jira'] })).match).toEqual({ origins: ['github', 'jira'] });
  });

  it('checks a list in order, so the second of two equal names is the duplicate', () => {
    const problems = rulesProblems([rule(), rule({ name: 'other' }), rule({ name: 'BUGS' })]);
    expect([...problems.keys()]).toEqual([2]);
  });
});

describe('JSON round trip', () => {
  it('keeps every condition and leaves empty ones out', () => {
    const raw = {
      name: 'agent label', enabled: true, events: ['updated'],
      updated: { labelsAdded: ['agent'] },
      match: { projects: ['PROJ'], labels: { any: ['bug'], none: ['wontfix'] }, priorities: ['urgent', 'high'], excludeActors: ['bot@example.com'], title: 'crash' },
      deliver: { thread: THREAD, mode: 'task', once: true, subject: 'Work on {identifier}: {title}' },
    };
    expect(toJson(fromJson(raw))).toEqual(raw);
  });

  it('reads the label list shorthand and the old plugin\'s defaults', () => {
    const r = fromJson({ name: 'x', events: ['created'], match: { labels: ['bug'] }, deliver: { thread: THREAD } });
    expect(r.labelsAny).toEqual(['bug']);
    expect(r.mode).toBe('inbox');
    expect(r.kind).toBe('status');
    expect(toJson(r)).toEqual({ name: 'x', enabled: true, events: ['created'], match: { labels: { any: ['bug'] } }, deliver: { thread: THREAD, mode: 'inbox', kind: 'status' } });
  });

  it('drops update filters when updates are not watched', () => {
    expect(toJson(rule({ events: ['created'], fields: ['labels'] })).updated).toBeUndefined();
  });

  it('splits comma lists', () => {
    expect(splitList(' bug, ui ,, regression\n')).toEqual(['bug', 'ui', 'regression']);
  });
});

describe('dry-run input', () => {
  it('takes an identifier or one event object', () => {
    expect(dryRunInput('identifier', ' PROJ-12 ', '')).toEqual({ input: { identifier: 'PROJ-12' } });
    expect(dryRunInput('identifier', 'PROJ', '')).toEqual({ error: 'identifier' });
    expect(dryRunInput('event', '', '{"type":"work_item.created"}')).toEqual({ input: { event: { type: 'work_item.created' } } });
    expect(dryRunInput('event', '', '[1]')).toEqual({ error: 'json' });
    expect(dryRunInput('event', '', '{nope')).toEqual({ error: 'json' });
  });
});

describe('Slack report rules', () => {
  const slack = (patch: Partial<PlaneRule> = {}) => ({ ...switchKind(rule(), true), ...patch });
  it('switch defaults and drop work item conditions on save', () => {
    const r = slack({ projects: ['PROJ'], slackChannels: ['bugs'], triggers: ['mention'] });
    expect(r.events).toEqual(['slack.report']);
    expect(r.subject).toBe(DEFAULT_SLACK_SUBJECT);
    expect(keys(r)).toEqual([]);
    expect(toJson(r)).toEqual({ name: 'bugs', enabled: true, events: ['slack.report'], match: { slackChannels: ['bugs'], triggers: ['mention'] }, deliver: { thread: THREAD, mode: 'inbox', kind: 'status' } });
    expect(toJson(fromJson(toJson(r)))).toEqual(toJson(r));
    expect(switchKind(r, false).subject).toBe('Plane {identifier}: {event}');
    expect(toJson(slack({ slackPrivate: false })).match).toEqual({ slackPrivate: false });
    expect(fromJson({ events: ['slack.report'], match: { slackPrivate: true } }).slackPrivate).toBe(true);
  });
  it('mirror the device checks', () => {
    expect(keys(slack({ events: ['slack.report', 'created'] }))).toContain('events:plane.error.slackAlone');
    expect(keys(slack({ slackChannels: ['bad name'] }))).toEqual(['slackChannels:plane.error.channel']);
    expect(keys(slack({ body: '{identifier}' }))).toEqual(['body:plane.error.unknownPlaceholder']);
    expect(keys(slack({ body: '{reporter}' }))).toEqual(['body:plane.error.freeTextInBody']);
    expect(keys(slack({ subject: '{reporter} in {channelName}', body: '{ref} {permalink}' }))).toEqual([]);
    // Triggers are an open set (FEED.md revision 5): revision 4 and later tokens pass, only the shape is checked.
    expect(keys(slack({ triggers: ['bug', 'feature', 'followup', 'bug_tag', 'mention', 'later-kind'] }))).toEqual([]);
    expect(keys(slack({ triggers: ['bug report!'] }))).toEqual(['triggers:plane.error.trigger']);
    expect(fromJson({ events: ['slack.report'], match: { triggers: [' Followup '] } }).triggers).toEqual(['followup']);
  });
  it('dry run takes a Slack ref', () => {
    expect(dryRunInput('identifier', 'slack:T012:C034:1764800000.123456', '')).toEqual({ input: { identifier: 'slack:T012:C034:1764800000.123456' } });
    expect(dryRunInput('identifier', 'slack:T012:C034:1', '')).toEqual({ error: 'identifier' });
  });
});
