import { Check, X } from 'lucide-react';
import type { ThreadAnsweredRequestDto } from '@pockymoe/shared';
import { translate, useI18n } from '../../i18n';
import { formatLongTimestamp } from '../threadPresentation';
import { permissionOptionLabel } from './requestPresentation';
import { isOperationApproval } from './answeredRequests';

const PLAIN_YES = /^(yes|yes, proceed|allow|allow once|approve|accept|yes, just this once|yes, implement this plan)$/i;
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A form's yes and no are the Supervisor's words; "(Recommended)" was advice. */
const answerLabel = (answer: string) => answer === 'Yes' ? translate('chat.requestYes') : answer === 'No' ? translate('chat.requestNo')
  : answer.replace(/\s*\(recommended\)\s*$/i, '');

/** Who decided what, in words: "You denied this: keep the cache". */
function decision(record: ThreadAnsweredRequestDto): string {
  const name = record.sender ? record.sender.name?.trim() || record.sender.userId : translate('chat.answeredYou');
  const allowed = record.outcome === 'allowed';
  const option = allowed && record.option && !PLAIN_YES.test(record.option.trim()) ? permissionOptionLabel(record.option) : null;
  const said = translate(!isOperationApproval(record)
    ? allowed ? 'chat.answeredPlanApproved' : 'chat.answeredPlanRefused'
    // Allowing once is what allowing means; any other choice is said.
    : allowed ? option ? 'chat.answeredChose' : 'chat.answeredAllowed' : 'chat.answeredDenied', { name });
  const more = record.message ?? option;
  return more ? translate('chat.answeredWithWords', { said, words: more }) : said;
}

/**
 * A person's answer to one of the agent's requests. Under the operation it
 * decided on it leaves out what that row already says; on its own (`alone`) it
 * names it. A question shows each answer under what was asked.
 */
export function AnsweredRequest({ record, alone = false }: { record: ThreadAnsweredRequestDto; alone?: boolean }) {
  useI18n();
  const title = formatLongTimestamp(record.createdAt);
  if (record.kind === 'requestUserInput') {
    const by = record.sender ? record.sender.name?.trim() || record.sender.userId : null;
    return (
      <div className="answered-request is-question" data-outcome={record.outcome} title={title}>
        {record.answers?.length ? <dl>{record.answers.map((entry, index) => (
          <div key={index}>
            <dt>{entry.question}</dt>
            <dd>{by ? <b>{by}</b> : null}{entry.secret ? <em>{translate('chat.answeredSecret')}</em> : entry.answers.map(answerLabel).join(translate('common.listSeparator'))}</dd>
          </div>
        ))}</dl> : <dl><div><dt>{record.subject}</dt><dd><em>{translate('chat.answeredNothing')}</em></dd></div></dl>}
      </div>
    );
  }
  const Icon = record.outcome === 'allowed' ? Check : X;
  return (
    <p className="answered-request" data-outcome={record.outcome} title={title}>
      <Icon aria-hidden="true" />
      <span>{decision(record)}{alone && isOperationApproval(record) ? <code title={record.subject}>{flat(record.subject)}</code> : null}</span>
    </p>
  );
}
