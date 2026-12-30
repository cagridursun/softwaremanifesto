'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { b, displayVersion } from '@/lib/i18n/format';
import { useParticipation } from './ParticipationProvider';
import { ConsentField, consentBody, withConsent } from './ConsentField';
import { PublicSuggestionLink } from './PublicSuggestionLink';
import { RecoveryCode } from './RecoveryCode';
import { RichText } from './RichText';

type Kind = 'new-principle' | 'improve-principle' | 'feedback';
type PrincipleOption = { id: string; no: number; title: string };

type Props = {
  principles: PrincipleOption[];
  versionId: string;
  /** Public repository; when given, the public way to suggest is offered next to this private form. */
  repository?: string | null;
  /** Preselected principle (from the "propose a change" links): the form opens on "improve a principle". */
  initialPrinciple?: string;
};

const LIMITS = { title: [3, 140], text: [10, 2000], rationale: [10, 1500] } as const;

function newKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 40);
}

function charLength(text: string): number {
  return [...text.trim()].length;
}

export function SuggestionForm({ principles, versionId, repository, initialPrinciple }: Props) {
  const { notice, consentRequired, api, updateState, s, y } = useParticipation();
  const o = s.suggestion;
  const id = useId();
  const [kind, setKind] = useState<Kind>(initialPrinciple ? 'improve-principle' : 'new-principle');
  const [principle, setPrinciple] = useState(initialPrinciple ?? '');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [rationale, setRationale] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ text: string; address?: string } | null>(null);
  const [success, setSuccess] = useState('');
  const [issueUrl, setIssueUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const key = useRef('');
  const submitting = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    key.current = newKey();
  }, []);

  const choices: { value: Kind; name: string; description: string }[] = [
    { value: 'new-principle', name: o.newPrinciple, description: o.newPrincipleDescription },
    { value: 'improve-principle', name: o.improvePrinciple, description: o.improvePrincipleDescription },
    { value: 'feedback', name: o.feedback, description: o.feedbackDescription },
  ];
  const textLabel = kind === 'feedback' ? o.textFeedback : kind === 'new-principle' ? o.textNew : o.textImprove;
  const fieldId = (name: string) => `${id}-${name}`;

  const validate = (): Record<string, string> => {
    const h: Record<string, string> = {};
    if (kind === 'new-principle') {
      if (!title.trim()) h.title = o.errTitleEmpty;
      else if (charLength(title) < LIMITS.title[0]) h.title = b(o.errTitleShort, { n: LIMITS.title[0] });
      else if (charLength(title) > LIMITS.title[1]) h.title = b(o.errTitleLong, { n: LIMITS.title[1] });
    }
    if (kind === 'improve-principle' && !principle) h.principle = o.errPrinciple;
    if (!text.trim()) h.text = b(o.errTextEmpty, { field: textLabel });
    else if (charLength(text) < LIMITS.text[0]) h.text = b(o.errTextShort, { n: LIMITS.text[0] });
    else if (charLength(text) > LIMITS.text[1]) h.text = b(o.errTextLong, { n: LIMITS.text[1] });
    if (kind !== 'feedback' && !rationale.trim()) h.rationale = o.errRationaleEmpty;
    else if (rationale.trim() && charLength(rationale) < LIMITS.rationale[0]) h.rationale = b(o.errRationaleShort, { n: LIMITS.rationale[0] });
    else if (charLength(rationale) > LIMITS.rationale[1]) h.rationale = b(o.errRationaleLong, { n: LIMITS.rationale[1] });
    if (consentRequired('suggestion') && !consent) h.consent = o.errConsent;
    return h;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting.current) return; // a double click must not duplicate the suggestion
    setSuccess('');
    setIssueUrl(null);
    setFormError(null);
    const h = validate();
    setErrors(h);
    if (Object.keys(h).length) {
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }
    submitting.current = true;
    setPending(true);
    const result = await api('/api/suggestion', 'POST', {
      kind,
      principle: kind === 'new-principle' ? null : principle || null,
      version: versionId,
      title: kind === 'new-principle' ? title : null,
      text,
      rationale: rationale || null,
      idempotencyKey: key.current,
      consent: consentBody(notice, 'suggestion', consent),
    });
    submitting.current = false;
    setPending(false);
    if (!result.ok) {
      if (result.data.field) setErrors({ [result.data.field]: result.data.error });
      else setFormError({ text: result.data.error, address: result.data.current?.address ? y(result.data.current.address) : undefined });
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }
    updateState((previous) => withConsent(previous, notice, 'suggestion', consent));
    if (typeof result.data.recoveryCode === 'string') setRecoveryCode(result.data.recoveryCode);
    const sent = result.data.suggestion;
    setIssueUrl(sent?.issueUrl ?? null);
    setSuccess(result.data.isNew === false || result.data.duplicate ? o.successDuplicate : sent?.published ? (sent.issueUrl ? o.published : o.queued) : kind === 'feedback' ? o.successFeedback : o.successSuggestion);
    key.current = newKey();
    setTitle('');
    setText('');
    setRationale('');
    setConsent(false);
    setErrors({});
    window.dispatchEvent(new Event('slm-records-changed'));
    setTimeout(() => successRef.current?.focus(), 0);
  };

  if (!notice?.purposes.suggestion) return <p>{o.closed}</p>;
  const { published } = notice.purposes.suggestion;

  const errorList = Object.entries(errors);
  const chosen = kind === 'new-principle' ? undefined : principles.find((p) => p.id === principle);

  return (
    <form className="form" onSubmit={submit} noValidate aria-describedby={fieldId('privacy-note')}>
      {repository && !published ? (
        <div className="public-suggestion">
          <p>{o.githubText}</p>
          <PublicSuggestionLink repository={repository} label={o.github} newTab={s.site.newTab} principle={chosen ? `${chosen.no}. ${chosen.title}` : undefined} />
        </div>
      ) : null}

      <p className="form-note" id={fieldId('privacy-note')}>
        <RichText text={o.warning} />
      </p>

      <div ref={summaryRef} tabIndex={-1} className="error-summary-wrap">
        {errorList.length || formError ? (
          <div className="error-summary" role="alert">
            {formError ? (
              <p>
                {formError.text} {formError.address ? <Link href={formError.address}>{o.goToCurrentText}</Link> : null}
              </p>
            ) : (
              <>
                <p>{o.errorTitle}</p>
                <ul>
                  {errorList.map(([field, message]) => (
                    <li key={field}>
                      <a href={`#${fieldId(field)}`}>{message}</a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}
      </div>

      <fieldset className="choice-group" id={fieldId('kind')}>
        <legend>{o.question}</legend>
        {choices.map((x) => (
          <label key={x.value} className="choice">
            <input type="radio" name={fieldId('kind-choice')} value={x.value} checked={kind === x.value} onChange={() => setKind(x.value)} />
            <span>
              <strong>{x.name}</strong>
              <span className="small"> {x.description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {kind !== 'new-principle' ? (
          <div className="field">
            <label htmlFor={fieldId('principle')}>
              {o.relatedPrinciple} {kind === 'feedback' ? <span className="optional">{o.optional}</span> : null}
            </label>
            <select
              id={fieldId('principle')}
              value={principle}
              onChange={(e) => setPrinciple(e.target.value)}
              aria-invalid={errors.principle ? true : undefined}
              aria-describedby={errors.principle ? fieldId('principle-error') : undefined}
            >
              <option value="">{kind === 'feedback' ? o.wholeText : o.choosePrinciple}</option>
              {principles.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.no}. {i.title}
                </option>
              ))}
            </select>
            {errors.principle ? (
              <p className="field-error" id={fieldId('principle-error')}>
                {errors.principle}
              </p>
            ) : null}
          </div>
      ) : null}

      {kind === 'new-principle' ? (
        <div className="field">
          <label htmlFor={fieldId('title')}>{o.title}</label>
          <input
            id={fieldId('title')}
            type="text"
            value={title}
            maxLength={LIMITS.title[1]}
            onChange={(e) => setTitle(e.target.value)}
            autoComplete="off"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? fieldId('title-error') : undefined}
          />
          {errors.title ? (
            <p className="field-error" id={fieldId('title-error')}>
              {errors.title}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="field">
        <label htmlFor={fieldId('text')}>{textLabel}</label>
        <textarea
          id={fieldId('text')}
          rows={6}
          value={text}
          maxLength={LIMITS.text[1]}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={errors.text ? true : undefined}
          aria-describedby={`${fieldId('text-counter')}${errors.text ? ` ${fieldId('text-error')}` : ''}`}
        />
        <p className="counter-row" id={fieldId('text-counter')}>
          {b(o.counter, { n: charLength(text), max: LIMITS.text[1] })}
        </p>
        {errors.text ? (
          <p className="field-error" id={fieldId('text-error')}>
            {errors.text}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor={fieldId('rationale')}>
          {o.rationale} {kind === 'feedback' ? <span className="optional">{o.optional}</span> : null}
        </label>
        <textarea
          id={fieldId('rationale')}
          rows={4}
          value={rationale}
          maxLength={LIMITS.rationale[1]}
          onChange={(e) => setRationale(e.target.value)}
          aria-invalid={errors.rationale ? true : undefined}
          aria-describedby={errors.rationale ? fieldId('rationale-error') : undefined}
        />
        {errors.rationale ? (
          <p className="field-error" id={fieldId('rationale-error')}>
            {errors.rationale}
          </p>
        ) : null}
      </div>

      <ConsentField
          purpose="suggestion"
          inputId={fieldId('consent')}
          checked={consent}
          onChangeValue={(d) => {
            setConsent(d);
            if (d) setErrors(({ consent: _r, ...rest }) => rest);
          }}
          error={errors.consent}
        />

      <p className="small">{b(o.versionRead, { version: displayVersion(versionId) })}</p>

      <div className="button-row">
        <button type="submit" className="button" disabled={pending}>
          {pending ? o.sending : kind === 'feedback' ? o.sendFeedback : o.sendSuggestion}
        </button>
      </div>

      <div role="status" aria-live="polite">
        {success ? (
          <p className="success" ref={successRef} tabIndex={-1}>
            {success}{' '}
            {issueUrl ? (
              <a href={issueUrl} target="_blank" rel="noopener noreferrer">
                {o.openIssue}
                <span className="visually-hidden"> ({s.site.newTab})</span>
              </a>
            ) : null}{' '}
            <RichText text={o.successTail} a={(c) => <Link href={`${y('/participate')}#my-records`}>{c}</Link>} />
          </p>
        ) : null}
      </div>
      {recoveryCode ? <RecoveryCode code={recoveryCode} /> : null}
    </form>
  );
}
