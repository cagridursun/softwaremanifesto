'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { b, displayVersion, formatDate } from '@/lib/i18n/format';
import type { PersonalRecords, SuggestionRecord } from '@/lib/participation';
import { useParticipation } from './ParticipationProvider';
import { RecoveryCode } from './RecoveryCode';
import { RichText } from './RichText';

type PrincipleName = { no: number; title: string; slug: string };

type Props = {
  principleNames: Record<string, PrincipleName>;
  knownVersions: string[];
  contactChannel: string | null;
};

/** Signature management, suggestion status, data download and erasure. Only this browser ID's own records are shown. */
export function ParticipationManager({ principleNames, knownVersions, contactChannel }: Props) {
  const { api, refresh: refreshState, s, y, locale } = useParticipation();
  const t = s.manager;
  const [records, setRecords] = useState<PersonalRecords | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [approval, setApproval] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const container = useRef<HTMLDivElement>(null);

  // A confirmation replaces the button that was pressed, so focus moves to the first button of the confirmation.
  useEffect(() => {
    if (approval) container.current?.querySelector<HTMLButtonElement>('[data-confirm]')?.focus();
  }, [approval]);
  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  const itemLabel = (action: string, item: string) => b(t.itemLabel, { action, item: item.length > 60 ? `${item.slice(0, 58)}…` : item });
  const reasonNames: Record<string, string> = { 'personal-data': s.comments.reasonPersonalData, harassment: s.comments.reasonHarassment, illegal: s.comments.reasonIllegal, spam: s.comments.reasonSpam, other: s.comments.reasonOther };
  const statusNames: Record<string, string> = { 'under-review': t.statusUnderReview, 'in-consideration': t.statusInConsideration, accepted: t.statusAccepted, 'not-included': t.statusNotIncluded };
  const kindNames: Record<string, string> = { 'new-principle': s.suggestion.newPrinciple, 'improve-principle': s.suggestion.improvePrinciple, feedback: s.suggestion.feedback };
  const purposeNames: Record<string, string> = { signature: t.purposeSignature, reaction: t.purposeReaction, suggestion: t.purposeSuggestion, comment: t.purposeComment };

  const targetName = (target: string): { name: string; address: string | null } => {
    if (target.startsWith('principle:')) {
      const principle = principleNames[target.slice('principle:'.length)];
      return principle ? { name: b(t.principleTarget, { no: principle.no, title: principle.title }), address: y(`/principles/${principle.slug}`) } : { name: t.removedPrinciple, address: null };
    }
    if (target.startsWith('draft:')) return { name: b(t.draftSupport, { version: displayVersion(target.slice('draft:'.length)) }), address: null };
    return { name: target, address: null };
  };

  const load = useCallback(async () => {
    try {
      const reply = await fetch('/api/participation', { cache: 'no-store', credentials: 'same-origin', headers: { 'X-Locale': locale } });
      const data = await reply.json();
      if (reply.ok) setRecords(data.participant ? data.records : null);
      else setError(t.loadFailed);
    } catch {
      setError(t.loadFailed);
    }
    setLoaded(true);
  }, [locale, t.loadFailed]);

  useEffect(() => {
    void load();
    const listener = () => void load();
    window.addEventListener('slm-records-changed', listener);
    return () => window.removeEventListener('slm-records-changed', listener);
  }, [load]);

  const perform = async (address: string, method: 'POST' | 'DELETE' | 'PATCH', body: unknown, successMessage: string) => {
    setMessage('');
    setError('');
    setApproval(null);
    const result = await api(address, method, body);
    if (!result.ok) {
      setError(result.data.error);
      return null;
    }
    if (typeof result.data.recoveryCode === 'string') setRecoveryCode(result.data.recoveryCode);
    if (result.data.identityDeleted) setRecoveryCode(null);
    setMessage(result.data.identityDeleted ? `${successMessage} ${s.signature.identityDeleted}` : successMessage);
    await Promise.all([load(), refreshState()]);
    return result;
  };

  if (!loaded) {
    return (
      <p role="status" aria-live="polite">
        {t.loading}
      </p>
    );
  }

  return (
    <div className="manager" ref={container}>
      <div role="status" aria-live="polite">
        {message ? (
          <p className="success" tabIndex={-1} ref={messageRef}>
            {message}
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="warning" role="alert">
          {error}
        </p>
      ) : null}
      {recoveryCode ? <RecoveryCode code={recoveryCode} /> : null}

      {!records && error ? null : !records ? (
        <p>
          <RichText text={t.emptyTitle} />
        </p>
      ) : (
        <>
          {records.signatures.length ? (
          <section aria-labelledby="my-signatures">
            <h3 id="my-signatures">{t.mySignatures}</h3>
            <ul className="record-list">
                {records.signatures.map((signature) => (
                  <li key={signature.version} className="record">
                    <div>
                      <p className="record-title">{b(t.version, { version: displayVersion(signature.version) })}</p>
                      <p className="small">
                        {b(t.signatureLine, { date: formatDate(signature.date, locale) })} ·{' '}
                        {knownVersions.includes(signature.version) ? <Link href={y(`/versions/${signature.version}`)}>{t.readTheText}</Link> : t.textMissing}
                      </p>
                    </div>
                    {approval === `signature:${signature.version}` ? (
                      <div className="button-row">
                        <button type="button" data-confirm className="button danger button-small" onClick={() => perform('/api/signature', 'DELETE', { version: signature.version }, t.signatureWithdrawn)}>
                          {t.confirmWithdraw}
                        </button>
                        <button type="button" className="button secondary button-small" onClick={() => setApproval(null)}>
                          {t.cancel}
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="button secondary button-small" aria-label={itemLabel(t.withdrawMySignature, b(t.version, { version: displayVersion(signature.version) }))} onClick={() => setApproval(`signature:${signature.version}`)}>
                        {t.withdrawMySignature}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
          </section>
          ) : null}

          {records.suggestions.length ? (
          <section aria-labelledby="my-suggestions">
            <h3 id="my-suggestions">{t.mySuggestions}</h3>
            <ul className="record-list">
                {records.suggestions.map((suggestion) => (
                  <li key={suggestion.id} className="record record-stacked">
                    <div className="record-head">
                      <p className="record-title">
                        {kindNames[suggestion.kind]}
                        {suggestion.title ? `: ${suggestion.title}` : ''}
                      </p>
                      <span className={`badge status-${suggestion.status}`}>{suggestion.issueUrl && suggestion.status === 'under-review' ? t.issuePublished : statusNames[suggestion.status]}</span>
                    </div>
                    <p className="small">
                      {suggestion.principle ? `${targetName(`principle:${suggestion.principle}`).name} · ` : ''}
                      {b(t.suggestionLine, { version: displayVersion(suggestion.version), date: formatDate(suggestion.created, locale) })}
                    </p>
                    {editingId === suggestion.id ? (
                      <SuggestionEditor
                        suggestion={suggestion}
                        cancel={() => setEditingId(null)}
                        save={async (fields) => {
                          const result = await perform(`/api/suggestion/${suggestion.id}`, 'PATCH', fields, t.suggestionEdited);
                          if (result) setEditingId(null);
                        }}
                      />
                    ) : (
                      <>
                        <p className="raw-text">{suggestion.text}</p>
                        {suggestion.rationale ? (
                          <p className="raw-text small">
                            <strong>{t.yourRationale}</strong> {suggestion.rationale}
                          </p>
                        ) : null}
                      </>
                    )}
                    {suggestion.editorNote ? (
                      <p className="editor-note">
                        <strong>{t.editorNote}</strong> {suggestion.editorNote}
                      </p>
                    ) : suggestion.status === 'under-review' && !suggestion.published ? (
                      <p className="small">{t.notReviewed}</p>
                    ) : null}
                    {suggestion.issueUrl ? (
                      <p className="small">
                        <a href={suggestion.issueUrl} target="_blank" rel="noopener noreferrer">
                          {s.suggestion.openIssue}
                          <span className="visually-hidden"> ({s.site.newTab})</span>
                        </a>
                      </p>
                    ) : suggestion.published ? (
                      <p className="small">{t.issueQueued}</p>
                    ) : null}
                    {suggestion.implementedIn ? (
                      <p className="editor-note">
                        <RichText text={b(t.implementedText, { version: displayVersion(suggestion.implementedIn) })} />{' '}
                        {knownVersions.includes(suggestion.implementedIn) ? <Link href={y(`/versions/${suggestion.implementedIn}`)}>{t.readVersionLabel}</Link> : null}
                      </p>
                    ) : null}
                    {editingId === suggestion.id ? null : approval === `suggestion:${suggestion.id}` ? (
                      <div className="button-row">
                        <button type="button" data-confirm className="button danger button-small" onClick={() => perform(`/api/suggestion/${suggestion.id}`, 'DELETE', {}, suggestion.published ? t.issueWithdrawn : t.suggestionWithdrawn)}>
                          {t.confirmWithdrawDelete}
                        </button>
                        <button type="button" className="button secondary button-small" onClick={() => setApproval(null)}>
                          {t.cancel}
                        </button>
                      </div>
                    ) : (
                      <div className="button-row">
                        {suggestion.status === 'under-review' && !suggestion.published ? (
                          <button type="button" className="button secondary button-small" aria-label={itemLabel(t.edit, suggestion.title ?? suggestion.text)} onClick={() => setEditingId(suggestion.id)}>
                            {t.edit}
                          </button>
                        ) : null}
                        <button type="button" className="button secondary button-small" aria-label={itemLabel(t.withdraw, suggestion.title ?? suggestion.text)} onClick={() => setApproval(`suggestion:${suggestion.id}`)}>
                          {t.withdraw}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
          </section>
          ) : null}

          {records.comments.length ? (
          <section aria-labelledby="my-comments">
            <h3 id="my-comments">{t.myComments}</h3>
            <ul className="record-list">
                {records.comments.map((comment) => {
                  const h = targetName(comment.target);
                  return (
                    <li key={comment.id} className="record record-stacked">
                      <p className="small">
                        {h.address ? <Link href={`${h.address}#comments`}>{h.name}</Link> : h.name} · {formatDate(comment.created, locale)}
                      </p>
                      <p className="raw-text">{comment.text}</p>
                      {comment.hiddenAt ? (
                        <p className="editor-note">
                          {b(t.commentHidden, { date: formatDate(comment.hiddenAt, locale), reason: reasonNames[comment.hiddenReason ?? 'other'] ?? s.comments.reasonOther })} {comment.hiddenNote}{' '}
                          <RichText text={t.commentHiddenAppeal} a={(c) => <Link href={y('/contact')}>{c}</Link>} />
                        </p>
                      ) : null}
                      {approval === `comment:${comment.id}` ? (
                        <div className="button-row">
                          <button type="button" data-confirm className="button danger button-small" onClick={() => perform('/api/comment', 'DELETE', { id: comment.id }, t.commentDeleted)}>
                            {s.comments.confirmDelete}
                          </button>
                          <button type="button" className="button secondary button-small" onClick={() => setApproval(null)}>
                            {t.cancel}
                          </button>
                        </div>
                      ) : (
                        <button type="button" className="button secondary button-small" aria-label={itemLabel(s.comments.delete, comment.text)} onClick={() => setApproval(`comment:${comment.id}`)}>
                          {s.comments.delete}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
          </section>
          ) : null}

          {records.reactions.length ? (
          <section aria-labelledby="my-reactions">
            <h3 id="my-reactions">{t.mySupport}</h3>
            <p className="small">{t.supportNote}</p>
            <ul className="record-list">
                {records.reactions.map((reaction) => {
                  const h = targetName(reaction.target);
                  return (
                    <li key={reaction.target} className="record">
                      <div>
                        <p className="record-title">{h.address ? <Link href={h.address}>{h.name}</Link> : h.name}</p>
                        <p className="small">{formatDate(reaction.date, locale)}</p>
                      </div>
                      <button type="button" className="button secondary button-small" aria-label={itemLabel(t.undoLabel, h.name)} onClick={() => perform('/api/reaction', 'POST', { target: reaction.target, active: false }, t.supportWithdrawn)}>
                        {t.undoLabel}
                      </button>
                    </li>
                  );
                })}
              </ul>
          </section>
          ) : null}

          <section aria-labelledby="my-data">
            <h3 id="my-data">{t.myData}</h3>
            <p className="small">
              {b(t.myDataLine, { date: formatDate(records.created, locale), n: records.sessionCount })}
              {records.consents.length
                ? ` ${b(t.consents, { list: records.consents.map((r) => b(t.consentItem, { purpose: purposeNames[r.purpose] ?? r.purpose, version: r.textVersion, date: formatDate(r.granted, locale) })).join('; ') })}`
                : ''}
            </p>
            <div className="button-row">
              <a className="button secondary" href="/api/participation?download=1" download="my-participation-data.json">
                {t.download}
              </a>
              <button type="button" className="button secondary" onClick={() => perform('/api/recovery/rotate', 'POST', {}, t.newCodeMessage)}>
                {t.newCode}
              </button>
              {approval === 'all' ? (
                <>
                  <button type="button" data-confirm className="button danger" onClick={() => perform('/api/participation', 'DELETE', {}, t.allDeleted)}>
                    {t.confirmDeleteAll}
                  </button>
                  <button type="button" className="button secondary" onClick={() => setApproval(null)}>
                    {t.cancel}
                  </button>
                </>
              ) : (
                <button type="button" className="button secondary" onClick={() => setApproval('all')}>
                  {t.deleteAll}
                </button>
              )}
            </div>
          </section>
        </>
      )}

      <RecoveryForm
        hasRecords={!!records}
        contactChannel={contactChannel}
        ok={async () => {
          setMessage(t.recoveryDone);
          await Promise.all([load(), refreshState()]);
        }}
      />
    </div>
  );
}

function SuggestionEditor({ suggestion, save, cancel }: { suggestion: SuggestionRecord; save: (fields: { title: string | null; text: string; rationale: string | null }) => Promise<void>; cancel: () => void }) {
  const { s } = useParticipation();
  const t = s.manager;
  const id = useId();
  const [title, setTitle] = useState(suggestion.title ?? '');
  const [text, setText] = useState(suggestion.text);
  const [rationale, setRationale] = useState(suggestion.rationale ?? '');
  const [pending, setPending] = useState(false);
  return (
    <form
      className="form edit-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        await save({ title: suggestion.kind === 'new-principle' ? title : null, text, rationale: rationale || null });
        setPending(false);
      }}
    >
      {suggestion.kind === 'new-principle' ? (
        <div className="field">
          <label htmlFor={`${id}-b`}>{t.editTitle}</label>
          <input id={`${id}-b`} type="text" value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </div>
      ) : null}
      <div className="field">
        <label htmlFor={`${id}-m`}>{t.editText}</label>
        <textarea id={`${id}-m`} rows={5} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-g`}>{t.editRationale}</label>
        <textarea id={`${id}-g`} rows={3} value={rationale} maxLength={1500} onChange={(e) => setRationale(e.target.value)} />
      </div>
      <div className="button-row">
        <button type="submit" className="button button-small" disabled={pending}>
          {t.editSave}
        </button>
        <button type="button" className="button secondary button-small" onClick={cancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

/** The recovery code is sent in a POST body; it never reaches the address bar, the history or a log. */
function RecoveryForm({ hasRecords, contactChannel, ok }: { hasRecords: boolean; contactChannel: string | null; ok: () => Promise<void> }) {
  const { api, s, y } = useParticipation();
  const t = s.manager;
  const id = useId();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!code.trim()) {
      setError(t.recoveryEmpty);
      return;
    }
    setError('');
    setPending(true);
    const result = await api('/api/recovery', 'POST', { code });
    setPending(false);
    if (!result.ok) {
      setError(result.data.error);
      return;
    }
    setCode('');
    await ok();
  };

  return (
    <details className="recovery">
      <summary>{t.recoveryTitle}</summary>
      <p className="small">
        {hasRecords ? `${t.recoveryOtherDevice} ` : ''}
        {t.recoveryDescription}
      </p>
      <form className="form inline-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor={id}>{t.recoveryLabel}</label>
          <input
            id={id}
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            maxLength={60}
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {error ? (
            <p className="field-error" id={`${id}-error`} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <button type="submit" className="button" disabled={pending}>
          {pending ? t.recoveryChecking : t.recoverySubmit}
        </button>
      </form>
      <p className="small">
        <RichText text={b(t.recoveryLost, { channel: contactChannel ? `: ${contactChannel}` : '' })} a={(c) => <Link href={`${y('/privacy')}#rights`}>{c}</Link>} />
      </p>
    </details>
  );
}
