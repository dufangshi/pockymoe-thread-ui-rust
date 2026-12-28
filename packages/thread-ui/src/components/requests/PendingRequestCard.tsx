import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, CornerDownLeft } from 'lucide-react';
import type { RespondThreadActionRequestInput, ThreadActionQuestionDto, ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';
import { DiffDetail } from '../DiffDetail';
import { StatusMark } from '../StatusMark';
import { GraphChatMessageContent } from '../graph-chat/GraphChatMessageContent';
import { forgetRequestDraft, useRequestDraft } from './requestDrafts';
import {
  asksForWords, optionTone, permissionOptionLabel, requestReason, requestSubject, requestTitle, requestTopic,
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
  // Only one way to say something along with a refusal: the harness's own
  // option for it, or one more action where it has none.
  const wordsOption = request.acceptsMessage ? options.find((option) => asksForWords(option.label)) : undefined;
  const reason = isDecision ? requestReason(request) : request.description?.trim() || null;
  const subject = requestSubject(request);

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
  const submit = () => {
    if (missing) return;
    respond('submit', { answers: Object.fromEntries(request.questions.map((entry) => [entry.id, { answers: answersOf(entry) }] as const).filter(([, { answers }]) => answers.length > 0)) });
  };
  const submitOnEnter = (event: KeyboardEvent) => {
    // Enter that picks an input method's candidate is not an answer.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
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
    <section className="request-card" data-topic={topic} aria-labelledby={titleId} aria-busy={sending || undefined}>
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
            {topic === 'edit' && isDiff(item?.detailText) ? <div className="request-card-diff"><DiffDetail text={item.detailText.trimEnd()} compact /></div> : null}
            {reason && topic === 'plan' ? <div className="request-card-plan"><GraphChatMessageContent content={reason} readOnly /></div>
              : reason ? <p className="request-card-reason">{reason}</p> : null}
          </>
        ) : (
          <>
            {reason ? <p className="request-card-reason">{reason}</p> : null}
            {request.questions.map((entry) => (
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
          {options.length ? options.map((option, index) => {
            const tone = optionTone(option, index);
            const opensWords = option === wordsOption;
            return (
              <button key={option.label} type="button" className={`request-card-button is-${tone}`} disabled={disabled}
                onClick={() => opensWords ? openWords() : respond(option.label, { answers: { [question!.id]: { answers: [option.label] } } })}>
                {label(option.label, permissionOptionLabel(option.label))}
              </button>
            );
          }) : (
            // A decision without choices still needs a way out: a bare
            // allow/deny lets the Supervisor pick the source's own option.
            <>
              <button type="button" className="request-card-button is-once" disabled={disabled} onClick={() => respond('allow', { allow: true })}>{label('allow', translate('chat.approveRequest'))}</button>
              <button type="button" className="request-card-button is-reject" disabled={disabled} onClick={() => respond('deny', { allow: false })}>{label('deny', translate('chat.denyRequest'))}</button>
            </>
          )}
          {request.acceptsMessage && !wordsOption ? (
            <button type="button" className="request-card-button is-words" disabled={disabled} onClick={openWords}>{translate(topic === 'plan' ? 'chat.optionPlanTell' : 'chat.optionRejectTell')}</button>
          ) : null}
        </div>
      ) : (
        <div className="request-card-actions">
          {/* Every question can be declined: ACP and native Codex get an empty
              or cancelled answer, native Claude a refusal. */}
          <button type="button" className="request-card-button" disabled={disabled} onClick={() => respond('decline', { allow: false })}>{label('decline', translate('chat.declineRequest'))}</button>
          <button type="button" className="request-card-button is-primary" disabled={disabled || missing > 0} onClick={submit}
            title={missing ? translate('chat.requestMissing', { count: missing }) : undefined}>
            {label('submit', translate('chat.submit'))}{required.length > 1 && missing > 0 && !sending ? <small>{required.length - missing}/{required.length}</small> : null}
          </button>
        </div>
      )}
    </section>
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
      {options.map((option) => {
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
