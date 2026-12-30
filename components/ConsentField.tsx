'use client';

import Link from 'next/link';
import { type Ref, useId } from 'react';
import { b } from '@/lib/i18n/format';
import type { Purpose } from '@/lib/data-processing';
import { useParticipation } from './ParticipationProvider';
import { RichText } from './RichText';

type Props = {
  purpose: Purpose;
  checked: boolean;
  onChangeValue: (value: boolean) => void;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Id of the checkbox, so that an error summary can link to it. */
  inputId?: string;
};

/**
 * Two separate, headed blocks before every form: the short privacy notice (information, nothing to
 * accept) and, when the purpose relies on it, an explicit consent choice that is never pre-ticked.
 */
export function ConsentField({ purpose, checked, onChangeValue, error, inputRef, inputId }: Props) {
  const { notice, consentRequired, s, y, locale } = useParticipation();
  const fallback = useId();
  const id = inputId ?? fallback;
  const details = notice?.purposes[purpose];
  if (!notice || !details) return null;
  // If the notice and consent text have no translation they are shown in Turkish and marked as such.
  const textLocale = notice.textLocale !== locale ? notice.textLocale : undefined;

  return (
    <div className="notice">
      {textLocale ? <p className="small">{s.translation.turkishOnly}</p> : null}
      {consentRequired(purpose) ? (
        <>
          <p className="notice-title" id={`${id}-title`}>
            {s.consent.consentTitle}
          </p>
          <div className="consent-row">
            <input
              id={id}
              ref={inputRef}
              type="checkbox"
              checked={checked}
              onChange={(event) => onChangeValue(event.target.checked)}
              aria-describedby={`${id}-title${error ? ` ${id}-error` : ''}`}
              aria-invalid={error ? true : undefined}
            />
            <label htmlFor={id} lang={textLocale}>
              {details.consentText}
            </label>
          </div>
        </>
      ) : details.consentRequired ? (
        <p className="small">{s.consent.recorded}</p>
      ) : null}
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      <div className="notice-summary">
        <p className="notice-title">{s.consent.noticeTitle}</p>
        <p>
          <RichText
            text={b(s.consent.digest, { description: details.description, days: details.retentionDays, controller: notice.dataController })}
            a={(c) => <Link href={y('/privacy')}>{c}</Link>}
          />
        </p>
      </div>
    </div>
  );
}

/** Consent payload to attach to a request. */
export function consentBody(notice: ReturnType<typeof useParticipation>['notice'], purpose: Purpose, checked: boolean) {
  const details = notice?.purposes[purpose];
  return details && checked ? { textVersion: details.consentTextVersion } : undefined;
}

/** Adds a consent just given to the browser's participation state. */
export function withConsent<T extends { consents: { purpose: string; textVersion: string }[] }>(state: T, notice: ReturnType<typeof useParticipation>['notice'], purpose: Purpose, given: boolean): T {
  const textVersion = notice?.purposes[purpose]?.consentTextVersion;
  return given && textVersion ? { ...state, consents: [...state.consents, { purpose, textVersion }] } : state;
}
