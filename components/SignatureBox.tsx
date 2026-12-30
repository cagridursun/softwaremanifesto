'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { b, displayVersion, formatNumber, plural } from '@/lib/i18n/format';
import { routePath } from '@/lib/i18n/locales';
import { rankLayout } from '@/lib/ranks';
import { useParticipation } from './ParticipationProvider';
import { ConsentField, consentBody, withConsent } from './ConsentField';
import { Ranks } from './Ranks';
import { RecoveryCode } from './RecoveryCode';
import { RichText } from './RichText';
import { ShareButtons } from './ShareButtons';
import { Cloth } from './Mark';

type Props = {
  /** digest: content hash of the text the visitor read in this locale. */
  version: { id: string; digest: string; trial: boolean };
  initialCount: number;
  /** If the translation is not current, the signature can only be given on the Turkish text. */
  openInLocale?: boolean;
  /** Mentions that the short lines on the page are summaries. */
  hasSummaries?: boolean;
  /** The version was closed: nothing new can be signed, the count and one's own signature remain. */
  versionClosed?: boolean;
  share: { publicSiteUrl: string | null; title: string; text: string };
};

/**
 * Signature per version. Two choices only: tick the consent, press the button. No name, email or
 * other identity data is requested; only the total of signatures for this version is public.
 */
export function SignatureBox({ version, initialCount, openInLocale = true, hasSummaries, versionClosed, share }: Props) {
  const { status, notice, api, updateState, consentRequired, s, y, locale } = useParticipation();
  const t = s.signature;
  const [count, setCount] = useState(initialCount);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [error, setError] = useState<{ text: string; address?: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<'saved' | 'already' | null>(null);
  const [withdrawn, setWithdrawn] = useState('');
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const consentInput = useRef<HTMLInputElement>(null);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const withdrawnNote = useRef<HTMLParagraphElement>(null);
  const withdrawButton = useRef<HTMLButtonElement>(null);
  const signed = status.signatures.includes(version.id);
  const open = !versionClosed && !!notice?.purposes.signature;
  const shown = displayVersion(version.id);
  const layout = rankLayout(count);

  // The form is replaced in place, so focus moves to what replaced it.
  useEffect(() => {
    if (result) doneHeading.current?.focus();
  }, [result]);
  useEffect(() => {
    if (withdrawn) withdrawnNote.current?.focus();
  }, [withdrawn]);

  const sign = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || !status.loaded) return;
    setError(null);
    setWithdrawn('');
    if (consentRequired('signature') && !consent) {
      setConsentError(t.consentError);
      consentInput.current?.focus();
      return;
    }
    setConsentError('');
    setPending(true);
    const reply = await api('/api/signature', 'POST', { version: version.id, locale, digest: version.digest, consent: consentBody(notice, 'signature', consent) });
    setPending(false);
    if (!reply.ok) {
      if (reply.data.code === 'consent-required') {
        setConsentError(reply.data.error);
        consentInput.current?.focus();
      } else setError({ text: reply.data.error, address: reply.data.current?.address });
      return;
    }
    setCount(reply.data.count ?? count);
    if (typeof reply.data.recoveryCode === 'string') setRecoveryCode(reply.data.recoveryCode);
    updateState((previous) => withConsent({ ...previous, signatures: [...new Set([...previous.signatures, version.id])] }, notice, 'signature', consent));
    setConsent(false);
    setResult(reply.data.isNew ? 'saved' : 'already');
  };

  const withdraw = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const reply = await api('/api/signature', 'DELETE', { version: version.id });
    setPending(false);
    setConfirming(false);
    if (!reply.ok) {
      setError({ text: reply.data.error });
      return;
    }
    setCount(reply.data.count ?? count);
    if (!reply.data.identityDeleted) updateState((previous) => ({ ...previous, signatures: previous.signatures.filter((x) => x !== version.id) }));
    setResult(null);
    setRecoveryCode(null);
    setWithdrawn(reply.data.identityDeleted ? `${t.withdrawnMessage} ${t.identityDeleted}` : t.withdrawnMessage);
  };

  return (
    <Cloth className="sign">
      <div className="sign-grid shell">
        <div className="sign-copy">
          <h2 id="signature-title">{open || signed ? t.title : t.closedTitle}</h2>
          {version.trial ? <p>{t.trialNote}</p> : null}
          <p>{t.promise}</p>
          {hasSummaries ? <p>{t.summaryNote}</p> : null}
          <div className="sign-count" aria-live="polite">
            {count > 0 ? (
              <p className="sign-number">
                <RichText text={plural(locale, count, t.activeSignatures)} />
              </p>
            ) : (
              open ? <p className="sign-zero">{t.zero}</p> : null
            )}
          </div>
          {count > 0 || open ? <Ranks count={count} trial={version.trial} own={result === 'saved'} /> : null}
          {count > 0 ? (
            <p className="small">
              {layout && layout.perStroke > 1 ? b(t.ranksLegendMany, { n: formatNumber(layout.perStroke, locale) }) : t.ranksLegend} {t.counterNote}
            </p>
          ) : null}
        </div>

        <div className="sign-sheet">
          {withdrawn && !signed ? (
            <p className="success" ref={withdrawnNote} tabIndex={-1}>
              {withdrawn}
            </p>
          ) : null}
          {signed ? (
            <div className="sign-done">
              <h3 ref={doneHeading} tabIndex={-1}>
                {result === 'saved' ? t.savedTitle : result === 'already' ? t.alreadySigned : t.youSigned}
              </h3>
              {recoveryCode ? <RecoveryCode code={recoveryCode} /> : null}
              <p>{t.savedText}</p>
              <ShareButtons routePath="/" publicSiteUrl={share.publicSiteUrl} title={share.title} text={share.text} />
              {confirming ? (
                <div className="button-row">
                  <button type="button" className="button danger" onClick={withdraw} disabled={pending} autoFocus>
                    {t.confirmWithdraw}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setConfirming(false);
                      setTimeout(() => withdrawButton.current?.focus(), 0);
                    }}
                  >
                    {t.cancel}
                  </button>
                </div>
              ) : (
                <p className="sign-links">
                  <Link href={y('/participate')}>{t.manage}</Link>
                  <button ref={withdrawButton} type="button" className="link-button" onClick={() => setConfirming(true)}>
                    {t.withdraw}
                  </button>
                </p>
              )}
            </div>
          ) : !open ? (
            <p>{t.closed}</p>
          ) : !openInLocale ? (
            <p role="note">
              {s.translation.signingClosed}{' '}
              <Link href={routePath('tr', `/versions/${version.id}`)} hrefLang="tr">
                {s.translation.readTurkish}
              </Link>
            </p>
          ) : (
            <form onSubmit={sign} noValidate aria-labelledby="signature-title">
              <ConsentField
                purpose="signature"
                checked={consent}
                inputRef={consentInput}
                onChangeValue={(value) => {
                  setConsent(value);
                  if (value) setConsentError('');
                }}
                error={consentError}
              />
              <p className="sign-declaration">{b(t.declaration, { version: shown })}</p>
              {error ? (
                <p className="warning" role="alert">
                  {error.text} {error.address ? <Link href={error.address}>{t.readCurrentText}</Link> : null}
                </p>
              ) : null}
              <button type="submit" className="button large" aria-disabled={pending || undefined}>
                {pending ? t.saving : t.submit}
              </button>
            </form>
          )}
          {signed && error ? (
            <p className="warning" role="alert">
              {error.text}
            </p>
          ) : null}

          <details>
            <summary>{t.detailsTitle}</summary>
            <p>{b(t.detailsVersion, { version: shown })}</p>
            <p>{b(t.detailsRecord, { hash: version.digest.replace('sha256:', '').slice(0, 12) })}</p>
            <p>{t.detailsWithdraw}</p>
            <p>
              <Link href={y(`/versions/${version.id}`)}>{t.readCopy}</Link>
            </p>
          </details>
        </div>
      </div>
    </Cloth>
  );
}
