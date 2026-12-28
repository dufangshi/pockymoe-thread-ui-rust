import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, CornerDownLeft, TriangleAlert } from 'lucide-react';
import type { RespondThreadActionRequestInput, ThreadActionQuestionDto, ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';
import { DiffDetail } from '../DiffDetail';
import { StatusMark } from '../StatusMark';
import { GraphChatMessageContent } from '../graph-chat/GraphChatMessageContent';
import { confirmAsync } from '../menu/confirmAsync';
import { ComposerMenuSurface } from '../composer/ComposerMenuSurface';
import { commandDanger, DANGER_TEXT } from './dangerousCommand';
import { allowReviewed, isReviewRequest } from './reviewRequests';
import { forgetRequestDraft, useRequestDraft } from './requestDrafts';
import {
  asksForWords, optionTone, permissionOptionLabel, requestReason, requestSubject, requestTitle, requestTopic, type RequestOption,
} from './requestPresentation';

/** Rejects when the answer did not get through; `gone` when there is nothing left
    to answer (answered on another device, or the turn that asked has ended). */
export type RespondToRequest = (requestId: string, input: RespondThreadActionRequestInput) => Promise<'gone' | void> | void;

export interface PendingRequestCardProps {
  request: ThreadActionRequestDto;
  busy?: boolean;
  onRespond?: RespondToRequest | undefined;
  /** The timeline item the request is about: its kind, and an edit's diff. */
  item?: ThreadHistoryItemDto | null | undefined;
  /** In the title row: which of several requests this is, and folding. */
  controls?: ReactNode;
  /** Ignore presses until then (`performance.now()`): the card has just taken
      the place of another one under the reader's finger. */
  armedAt?: number;
  onGone?: (() => void) | undefined;
}

const recommended = (label: string) => /\(recommended\)\s*$/i.test(label);
const plainLabel = (label: string) => label.replace(/\s*\(recommended\)\s*$/i, '').trim();
/** A patch, not a note about one. */
const isDiff = (text: string | null | undefined): text is string => Boolean(text && /^(?:@@ |--- |diff )/m.test(text));

/** The start of a change: its headers and the first lines after them. */
const DIFF_LINES = 12;
function diffStart(text: string): { text: string; hidden: number } {
  const lines = text.trimEnd().split('\n');
  const first = Math.max(0, lines.findIndex((line) => line.startsWith('@@ ')));
  // A cut that would hide only a line or two is not worth a button.
  const hidden = lines.length - (first + 1 + DIFF_LINES);
  return hidden > 2 ? { text: lines.slice(0, first + 1 + DIFF_LINES).join('\n'), hidden } : { text: lines.join('\n'), hidden: 0 };
}

/** The choices of an approval by weight: one allows, one refuses, and the rest
    (longer permissions, a lasting block) wait in the menu beside the first. */
export function weighOptions(options: readonly RequestOption[], topic: string, canSayMore: boolean) {
  const choices = options.map((option, index) => ({ option, tone: optionTone(option, index) }));
  const words = canSayMore ? choices.find(({ option }) => asksForWords(option.label)) : undefined;
  const allows = choices.filter(({ tone }) => tone !== 'reject');
  const refusals = choices.filter((choice) => choice.tone === 'reject' && choice !== words);
  const main = allows.find(({ tone }) => tone === 'once' && topic !== 'plan') ?? allows[0];
  // Not known to be a wider permission: it keeps a button of its own.
  const others = allows.filter((choice) => choice !== main && choice.tone === 'other');
  // A plan is kept in planning by saying what to change; saying nothing is rarer.
  const refuse = topic === 'plan' && canSayMore ? undefined : refusals[0];
  return {
    main: main?.option,
    refuse: refuse?.option,
    others: others.map(({ option }) => option),
    more: allows.filter((choice) => choice !== main && choice.tone !== 'other').map(({ option }) => option),
    moreRefusals: refusals.filter((choice) => choice !== refuse).map(({ option }) => option),
  };
}

/** Questions at a time: more than this many are asked one after the other. */
const QUESTIONS_AT_ONCE = 2;

/** One approval or question from an agent, with every way to answer it. */
export function PendingRequestCard({ request, busy = false, onRespond, item, controls, armedAt = 0, onGone }: PendingRequestCardProps) {
  useI18n();
  const titleId = useId();
  const [draft, update] = useRequestDraft(request);
  // The pressed answer, so its button says it is on the way.
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: () => void } | null>(null);
  const words = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const sending = busy || sent !== null;
  // A viewer who cannot answer sees the actions, greyed out.
  const disabled = sending || !onRespond;
  const topic = requestTopic(request, item);
  const isDecision = request.kind !== 'requestUserInput';
  const options = isDecision ? request.questions.find((question) => question.options?.length)?.options ?? [] : [];
  const question = request.questions.find((entry) => entry.options?.length) ?? request.questions[0] ?? null;
  const weighed = weighOptions(options, topic, Boolean(request.acceptsMessage));
  const card = useRef<HTMLElement>(null);
  const reason = isDecision ? requestReason(request) : request.description?.trim() || null;
  const subject = requestSubject(request);
  const danger = isDecision && topic === 'command' ? commandDanger(subject) : null;
  const diff = topic === 'edit' && isDiff(item?.detailText) ? item.detailText : null;
  const [wholeDiff, setWholeDiff] = useState(false);
  const cut = useMemo(() => diff ? diffStart(diff) : null, [diff]);

  const respond = (key: string, input: RespondThreadActionRequestInput) => {
    if (disabled || performance.now() < armedAt) return;
    setSent(key);
    setFailure(null);
    void Promise.resolve()
      .then(() => onRespond?.(request.id, input))
      .then((result) => { forgetRequestDraft(request.id); if (result === 'gone') onGone?.(); }, (error: unknown) => {
        if (!alive.current) return;
        setFailure({
          message: error instanceof Error && error.message ? error.message : translate('chat.requestNotSent'),
          retry: () => respond(key, input),
        });
      })
      .finally(() => { if (alive.current) setSent(null); });
  };
  /** Sends one of the harness's own options; a command that cannot be taken
      back is allowed only after a second look (ui-principles §11). */
  const choose = async (option: RequestOption | null) => {
    if (disabled || performance.now() < armedAt) return;
    const text = option ? permissionOptionLabel(option.label) : translate('chat.approveRequest');
    if (danger && !await confirmAsync({
      title: translate('chat.requestCommand'), description: `${translate(DANGER_TEXT[danger])}\n\n${subject}`, confirmLabel: text, tone: 'danger',
    })) return;
    if (!alive.current) return;
    if (option && isReviewRequest(request)) respond(option.label, allowReviewed(subject));
    else if (option) respond(option.label, { answers: { [question!.id]: { answers: [option.label] } } });
    else respond('allow', { allow: true });
  };
  const label = (key: string, text: string) => sent === key ? translate('chat.submitting') : text;
  // Said in words next to the reason: an answer that only looks sent leaves the
  // agent waiting for good (an exception to the quiet mark, ui-principles §11).
  const failed = failure && !sending ? (
    <div className="request-card-failed">
      <span>{translate('chat.requestNotSent')}</span>
      <ErrorMark message={translate('chat.requestNotSent')} detail={failure.message} />
      <button type="button" className="request-card-button" onClick={failure.retry}>{translate('common.retry')}</button>
    </div>
  ) : null;

  const answersOf = (entry: ThreadActionQuestionDto) => {
    const own = (draft.custom[entry.id] ?? '').trim();
    const picked = draft.picked[entry.id] ?? [];
    if (!entry.options?.length) return own ? [own] : [];
    // A single choice is one answer: the person's own words replace it.
    return entry.multiSelect ? [...picked, ...(own ? [own] : [])] : own ? [own] : picked;
  };
  const required = request.questions.filter((entry) => !entry.optional);
  const missing = required.filter((entry) => answersOf(entry).length === 0).length;
  const steps = !isDecision && request.questions.length > QUESTIONS_AT_ONCE ? request.questions.length : 0;
  const step = Math.min(draft.step ?? 0, Math.max(0, steps - 1));
  const lastStep = step >= steps - 1;
  const shownQuestions = steps ? request.questions.slice(step, step + 1) : request.questions;
  const stepOpen = steps > 0 && shownQuestions.some((entry) => !entry.optional && answersOf(entry).length === 0);
  const goTo = (next: number) => {
    update((current) => ({ ...current, step: next }));
    // Keyboard and screen reader follow to the question that is now shown.
    requestAnimationFrame(() => card.current?.querySelector<HTMLElement>('.request-card-question input')?.focus({ preventScroll: true }));
  };
  const submit = () => {
    if (steps && !lastStep) { if (!stepOpen) goTo(step + 1); return; }
    if (missing) return;
    respond('submit', { answers: Object.fromEntries(request.questions.map((entry) => [entry.id, { answers: answersOf(entry) }] as const).filter(([, { answers }]) => answers.length > 0)) });
  };
  const submitOnEnter = (event: KeyboardEvent) => {
    // Enter that picks an input method's candidate is not an answer.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  };
  /** 1–9 pick an answer while the focus is in the card and not in a text field. */
  const pickByDigit = (event: KeyboardEvent<HTMLElement>) => {
    if (disabled || isDecision || event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
    const target = event.target as HTMLElement;
    if (target.matches('textarea, input:not([type="radio"]):not([type="checkbox"])')) return;
    // With two questions in the card the digit answers the one in focus.
    const field = target.closest('.request-card-question') ?? card.current?.querySelector('.request-card-question');
    const choice = field?.querySelectorAll<HTMLInputElement>('.request-card-check')[Number(event.key) - 1];
    if (!choice) return;
    event.preventDefault();
    choice.focus({ preventScroll: true });
    choice.click();
  };
  const refuseWithWords = () => {
    const message = draft.words?.trim();
    if (message) respond('words', { allow: false, message });
  };
  const openWords = () => {
    if (disabled || performance.now() < armedAt) return;
    update((current) => ({ ...current, words: current.words ?? '' }));
    requestAnimationFrame(() => words.current?.focus());
  };

  return (
    <section ref={card} className="request-card" data-topic={topic} onKeyDown={pickByDigit} aria-labelledby={titleId} aria-busy={sending || undefined}>
      <header className="request-card-head">
        <StatusMark status="waiting" />
        <h3 id={titleId} className="request-card-title">{requestTitle(topic)}</h3>
        {controls}
      </header>
      <div className="request-card-body">
        {isDecision ? (
          <>
            {topic === 'command'
              ? <pre className="request-card-command"><code>{subject}</code></pre>
              : topic === 'plan' ? null : <p className="request-card-subject">{subject}</p>}
            {danger ? <p className="request-card-danger"><TriangleAlert aria-hidden="true" />{translate(DANGER_TEXT[danger])}</p> : null}
            {cut ? (
              <div className="request-card-diff">
                <DiffDetail text={wholeDiff ? diff!.trimEnd() : cut.text} compact />
                {cut.hidden ? <button type="button" className="request-card-more" aria-expanded={wholeDiff} onClick={() => setWholeDiff((open) => !open)}>
                  {wholeDiff ? translate('chat.showLess') : translate('chat.requestDiffMore', { count: cut.hidden })}</button> : null}
              </div>
            ) : null}
            {isReviewRequest(request) ? <p className="request-card-reason">{translate('chat.reviewNoVerdict')}</p> : null}
            {reason && topic === 'plan' ? <div className="request-card-plan"><GraphChatMessageContent content={reason} readOnly /></div>
              : reason ? <p className="request-card-reason">{reason}</p> : null}
          </>
        ) : (
          <>
            {reason ? <p className="request-card-reason">{reason}</p> : null}
            {shownQuestions.map((entry) => (
              <QuestionField key={entry.id} question={entry} disabled={disabled}
                picked={draft.picked[entry.id] ?? []} custom={draft.custom[entry.id] ?? ''}
                onPick={(picked) => update((current) => ({
                  ...current,
                  picked: { ...current.picked, [entry.id]: picked },
                  // Choosing one of the answers takes back the typed one.
                  custom: entry.multiSelect ? current.custom : { ...current.custom, [entry.id]: '' },
                }))}
                onCustom={(text) => update((current) => ({ ...current, custom: { ...current.custom, [entry.id]: text } }))}
                onKeyDown={submitOnEnter} />
            ))}
          </>
        )}
      </div>
      {failed}
      {isDecision && draft.words !== null && request.acceptsMessage ? (
        <div className="request-card-words">
          <textarea ref={words} className="request-card-field" value={draft.words} rows={2} disabled={disabled}
            aria-label={translate(topic === 'plan' ? 'chat.requestPlanHint' : 'chat.requestWords')} placeholder={translate(topic === 'plan' ? 'chat.requestPlanHint' : 'chat.requestWordsHint')}
            onChange={(event) => { const text = event.target.value; update((current) => ({ ...current, words: text })); }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); update((current) => ({ ...current, words: null })); return; }
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              refuseWithWords();
            }} />
          <div className="request-card-actions">
            <button type="button" className="request-card-button" disabled={sending} onClick={() => update((current) => ({ ...current, words: null }))}>{translate('chat.requestWordsBack')}</button>
            <button type="button" className="request-card-button is-primary" disabled={disabled || !draft.words.trim()} onClick={refuseWithWords}>{label('words', translate(topic === 'plan' ? 'chat.requestPlanSend' : 'chat.requestWordsSend'))}</button>
          </div>
        </div>
      ) : isDecision ? (
        <div className="request-card-actions is-choices">
          {/* A decision without choices still needs a way out: a bare
              allow/deny lets the Supervisor pick the source's own option. */}
          {weighed.main || !options.length ? (
            <AllowButton label={label(weighed.main?.label ?? 'allow', weighed.main ? permissionOptionLabel(weighed.main.label) : translate('chat.approveRequest'))}
              more={weighed.more} refusals={weighed.moreRefusals} disabled={disabled} sent={sent}
              onAllow={() => void choose(weighed.main ?? null)} onChoose={(option) => void choose(option)}
              onRefuse={(option) => respond(option.label, { answers: { [question!.id]: { answers: [option.label] } } })} />
          ) : null}
          {weighed.others.map((option) => (
            <button key={option.label} type="button" className="request-card-button" disabled={disabled} onClick={() => void choose(option)}>{label(option.label, permissionOptionLabel(option.label))}</button>
          ))}
          {weighed.refuse || !options.length ? (
            <button type="button" className="request-card-button is-reject" disabled={disabled}
              onClick={() => weighed.refuse ? respond(weighed.refuse.label, { answers: { [question!.id]: { answers: [weighed.refuse.label] } } }) : respond('deny', { allow: false })}>
              {label(weighed.refuse?.label ?? 'deny', weighed.refuse ? permissionOptionLabel(weighed.refuse.label) : translate('chat.denyRequest'))}
            </button>
          ) : null}
          {request.acceptsMessage ? (
            <button type="button" className="request-card-button is-words" disabled={disabled} onClick={openWords}>{translate(topic === 'plan' ? 'chat.optionPlanTell' : 'chat.optionRejectTell')}</button>
          ) : null}
        </div>
      ) : (
        <div className="request-card-actions">
          {steps ? <span className="request-card-step">{translate('chat.requestStep', { index: step + 1, count: steps })}</span> : null}
          {/* Every question can be declined: ACP and native Codex get an empty
              or cancelled answer, native Claude a refusal. */}
          <button type="button" className="request-card-button" disabled={disabled} onClick={() => respond('decline', { allow: false })}>{label('decline', translate('chat.declineRequest'))}</button>
          {steps && step > 0 ? <button type="button" className="request-card-button" disabled={disabled} onClick={() => goTo(step - 1)}>{translate('chat.requestStepBack')}</button> : null}
          <button type="button" className="request-card-button is-primary" disabled={disabled || (steps && !lastStep ? stepOpen : missing > 0)} onClick={submit}
            title={missing && (!steps || lastStep) ? translate('chat.requestMissing', { count: missing }) : undefined}>
            {steps && !lastStep ? translate('chat.requestStepNext') : label('submit', translate('chat.submit'))}
            {!steps && required.length > 1 && missing > 0 && !sending ? <small>{required.length - missing}/{required.length}</small> : null}
          </button>
        </div>
      )}
    </section>
  );
}

/** The answer that allows, with the farther-reaching ones in a menu beside it:
    a lasting permission is chosen on purpose, never next to a quick yes. */
function AllowButton({ label, more, refusals, disabled, sent, onAllow, onChoose, onRefuse }: {
  label: string;
  more: readonly RequestOption[];
  refusals: readonly RequestOption[];
  disabled: boolean;
  sent: string | null;
  onAllow: () => void;
  onChoose: (option: RequestOption) => void;
  onRefuse: (option: RequestOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!host.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  const main = <button type="button" className="request-card-button is-once" disabled={disabled} onClick={onAllow}>
    {[...more, ...refusals].some((option) => option.label === sent) ? translate('chat.submitting') : label}</button>;
  if (!more.length && !refusals.length) return main;
  const name = translate('chat.requestMoreWays');
  const row = (option: RequestOption, act: (option: RequestOption) => void) => (
    <button key={option.label} type="button" role="menuitem" className="request-card-way" onClick={() => { setOpen(false); act(option); }}>{permissionOptionLabel(option.label)}</button>
  );
  return (
    <span className="request-card-split" ref={host}>
      {main}
      <button type="button" className="request-card-button is-once" data-composer-menu-trigger="true" aria-haspopup="menu" aria-expanded={open}
        aria-label={name} title={name} disabled={disabled} onClick={() => setOpen((value) => !value)}><ChevronDown aria-hidden="true" /></button>
      {open && !disabled ? (
        <ComposerMenuSurface align="end" anchorSelector=".request-card-split" menu={{ onClose: () => setOpen(false) }} aria-label={name} className="request-card-ways">
          {more.map((option) => row(option, onChoose))}
          {more.length && refusals.length ? <div role="separator" /> : null}
          {refusals.map((option) => row(option, onRefuse))}
        </ComposerMenuSurface>
      ) : null}
    </span>
  );
}

function QuestionField({ question, picked, custom, disabled, onPick, onCustom, onKeyDown }: {
  question: ThreadActionQuestionDto;
  picked: readonly string[];
  custom: string;
  disabled: boolean;
  onPick: (picked: string[]) => void;
  onCustom: (text: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const id = useId();
  const options = question.options ?? [];
  const header = question.header.trim();
  const text = question.question.trim();
  const own = custom.trim().length > 0;
  // A tool form's yes/no field; the answer sent stays the Supervisor's word.
  const yesNo = options.length === 2 && options[0]!.label === 'Yes' && options[1]!.label === 'No';
  return (
    <fieldset className="request-card-question" disabled={disabled} aria-describedby={options.length && question.multiSelect ? `${id}-many` : undefined}>
      <legend>
        {header && header !== text ? <span className="request-card-topic">{header}</span> : null}
        <span className="request-card-ask">{text || header}</span>
        {options.length > 0 && question.multiSelect ? <small id={`${id}-many`}>{translate('chat.requestPickMany')}</small> : null}
        {question.optional ? <small>{translate('chat.requestOptional')}</small> : null}
      </legend>
      {options.map((option, index) => {
        // The person's own words stand in for a single choice.
        const checked = picked.includes(option.label) && (question.multiSelect || !own);
        return (
          <label key={option.label} className="request-card-option" data-checked={checked || undefined}>
            <input className="request-card-check" type={question.multiSelect ? 'checkbox' : 'radio'} name={id} checked={checked} disabled={disabled}
              onClick={() => { if (checked && question.optional && !question.multiSelect) onPick([]); }}
              onChange={() => onPick(question.multiSelect
                ? checked ? picked.filter((entry) => entry !== option.label) : [...picked, option.label]
                : [option.label])} />
            <span>
              <b>{yesNo ? translate(option.label === 'Yes' ? 'chat.requestYes' : 'chat.requestNo') : plainLabel(option.label)}{recommended(option.label) ? <em>{translate('chat.requestRecommended')}</em> : null}</b>
              {option.description && option.description !== option.label ? <small>{option.description}</small> : null}
            </span>
            {index < 9 ? <kbd aria-hidden="true">{index + 1}</kbd> : null}
            <Check aria-hidden="true" data-icon="picked" />
          </label>
        );
      })}
      {question.isOther || !options.length ? (
        <span className="request-card-own" data-filled={own || undefined}>
          <input className="request-card-field" type={question.isSecret ? 'password' : 'text'} value={custom} disabled={disabled}
            {...(question.isSecret ? { autoComplete: 'off' } : {})}
            aria-label={options.length ? translate('chat.customAnswer', { value1: header || text }) : text || header}
            placeholder={translate(options.length ? 'chat.enterACustomAnswer' : 'chat.requestAnswer')}
            onChange={(event) => onCustom(event.target.value)} onKeyDown={onKeyDown} />
          {own ? <CornerDownLeft aria-hidden="true" data-icon="enter" /> : null}
        </span>
      ) : null}
    </fieldset>
  );
}
