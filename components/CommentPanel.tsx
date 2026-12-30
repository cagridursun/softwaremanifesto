'use client';

import Link from 'next/link';
import { useCallback, useId, useRef, useState } from 'react';
import { b, plural, formatDate } from '@/lib/i18n/format';
import { COMMENT_LIMITS } from '@/lib/comment-validation';
import type { PublicComment } from '@/lib/participation';
import { useParticipation } from './ParticipationProvider';
import { ConsentField, consentBody, withConsent } from './ConsentField';
import { CommentReport } from './CommentReport';
import { RecoveryCode } from './RecoveryCode';
import { RichText } from './RichText';

type Props = {
  /** "principle:<id>" */
  target: string;
  /** Element id of the thread (also the #anchor). */
  anchor?: string;
  /** When true the thread starts closed behind a toggle (list pages); otherwise it is always open. */
  collapsible?: boolean;
  initialComments?: PublicComment[];
  initialCount: number;
  /** Shown to screen readers, e.g. "Principle 3, <title>". */
  topic: string;
  /** Further actions shown in the same row as the toggle. */
  children?: React.ReactNode;
};

const excerpt = (text: string) => (text.length > 60 ? `${text.slice(0, 58)}…` : text);

/** A short thread: composer and the newest three comments; the rest opens in place. Comments are public and carry no name. */
export function CommentPanel({ target, anchor = 'comments', collapsible = false, initialComments, initialCount, topic, children }: Props) {
  const { status, notice, consentRequired, api, updateState, s, y, locale } = useParticipation();
  const t = s.comments;
  const id = useId();
  const [comments, setComments] = useState<PublicComment[]>(initialComments ?? []);
  const [open, setOpen] = useState(!collapsible);
  const [showAll, setShowAll] = useState(false);
  const [count, setCount] = useState(initialCount);
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const consentInput = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const canPost = !!notice?.purposes.comment;

  const reload = useCallback(
    async (all: boolean = showAll) => {
      try {
        const reply = await fetch(`/api/comment?target=${encodeURIComponent(target)}${all ? '&all=1' : ''}`, { cache: 'no-store', headers: { 'X-Locale': locale } });
        const data = await reply.json();
        if (reply.ok) {
          setComments(data.comments);
          setCount(data.count);
        }
      } catch {
        /* the list stays as it was */
      }
    },
    [target, locale, showAll],
  );

  const toggle = async () => {
    setOpen(!open);
    if (!open && initialComments === undefined) await reload(false);
  };

  const expand = async () => {
    setShowAll(true);
    await reload(true);
  };

  const post = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || !status.loaded) return;
    setError('');
    setMessage('');
    setConsentError('');
    if ([...text.trim()].length < COMMENT_LIMITS.min) {
      setError(b(t.tooShort, { n: COMMENT_LIMITS.min }));
      textarea.current?.focus();
      return;
    }
    if (consentRequired('comment') && !consent) {
      setConsentError(t.consentError);
      consentInput.current?.focus();
      return;
    }
    setPending(true);
    const result = await api('/api/comment', 'POST', { target, text, consent: consentBody(notice, 'comment', consent) });
    setPending(false);
    if (!result.ok) {
      if (result.data.code === 'consent-required') setConsentError(result.data.error);
      else {
        setError(result.data.error);
        textarea.current?.focus();
      }
      return;
    }
    setText('');
    setConsent(false);
    if (typeof result.data.recoveryCode === 'string') setRecoveryCode(result.data.recoveryCode);
    updateState((previous) => withConsent({ ...previous, comments: [...new Set([...previous.comments, result.data.comment.id as string])] }, notice, 'comment', consent));
    setMessage(result.data.hidden ? t.hidden : t.posted);
    await reload();
    messageRef.current?.focus();
  };

  const remove = async (commentId: string) => {
    if (pending) return;
    setPending(true);
    const result = await api('/api/comment', 'DELETE', { id: commentId });
    setPending(false);
    setConfirming(null);
    if (!result.ok) {
      setError(result.data.error);
      return;
    }
    if (!result.data.identityDeleted) updateState((previous) => ({ ...previous, comments: previous.comments.filter((x) => x !== commentId) }));
    else setRecoveryCode(null);
    setMessage(t.deleted);
    await reload();
    messageRef.current?.focus();
  };

  const remaining = COMMENT_LIMITS.max - [...text].length;
  // While comments are closed an empty thread would only be noise.
  if (!canPost && count === 0) return children ? <div className="principle-actions">{children}</div> : null;

  const body = (
    <section className="comments" id={collapsible ? undefined : anchor} aria-labelledby={`${id}-title`}>
      {collapsible ? (
        <h3 id={`${id}-title`} className="visually-hidden">
          {t.title}: {topic}
        </h3>
      ) : (
        <h2 id={`${id}-title`}>
          {t.title} <span className="comment-total">({count})</span>
        </h2>
      )}

      {canPost ? (
        <form className="comment-composer" onSubmit={post} noValidate>
          <label htmlFor={`${id}-text`}>{t.intro}</label>
          <textarea
            id={`${id}-text`}
            ref={textarea}
            rows={3}
            value={text}
            maxLength={COMMENT_LIMITS.max}
            placeholder={t.placeholder}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-note${error ? ` ${id}-error` : ''}`}
            aria-invalid={error ? true : undefined}
          />
          <p className={`counter-row ${remaining < 40 ? 'counter-low' : ''}`}>{b(t.counter, { n: [...text].length, max: COMMENT_LIMITS.max })}</p>
          {error ? (
            <p className="field-error" role="alert" id={`${id}-error`}>
              {error}
            </p>
          ) : null}
          <p className="small" id={`${id}-note`}>
            <RichText text={t.publicNote} a={(c) => <Link href={y('/terms')}>{c}</Link>} />
          </p>
          {text.trim() ? (
            <ConsentField
              purpose="comment"
              checked={consent}
              inputRef={consentInput}
              onChangeValue={(value) => {
                setConsent(value);
                if (value) setConsentError('');
              }}
              error={consentError}
            />
          ) : null}
          <button type="submit" className="button" aria-disabled={pending || undefined}>
            {pending ? t.posting : t.submit}
          </button>
        </form>
      ) : (
        <p>{t.closed}</p>
      )}
      <p className="status-message" role="status" aria-live="polite" tabIndex={-1} ref={messageRef}>
        {message}
      </p>
      {recoveryCode ? <RecoveryCode code={recoveryCode} /> : null}

      {comments.length === 0 ? (
        count === 0 ? <p>{t.empty}</p> : null
      ) : (
        <>
          <h3 className="visually-hidden">{t.latest}</h3>
          <ul className="comment-list">
            {comments.map((comment) => {
              const mine = status.comments.includes(comment.id);
              return (
                <li key={comment.id} className={`comment ${mine ? 'comment-own' : ''}`}>
                  <p className="comment-meta">
                    <strong>{mine ? t.you : t.anon}</strong> <span aria-hidden="true">·</span> <time dateTime={comment.created}>{formatDate(comment.created, locale)}</time>
                  </p>
                  <p className="comment-text" lang={comment.locale !== locale ? comment.locale : undefined}>
                    {comment.text}
                  </p>
                  {!mine ? (
                    <CommentReport id={comment.id} label={b(t.reportLabel, { text: excerpt(comment.text) })} />
                  ) : confirming === comment.id ? (
                    <div className="button-row">
                      <button type="button" className="button danger button-small" onClick={() => remove(comment.id)} disabled={pending} autoFocus>
                        {t.confirmDelete}
                      </button>
                      <button type="button" className="button secondary button-small" onClick={() => setConfirming(null)}>
                        {t.cancel}
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="link-button" aria-label={b(t.deleteLabel, { text: excerpt(comment.text) })} onClick={() => setConfirming(comment.id)}>
                      {t.delete}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {count > comments.length ? (
            <button type="button" className="button secondary" onClick={expand}>
              {b(t.viewAll, { n: count })}
            </button>
          ) : null}
        </>
      )}
    </section>
  );

  if (!collapsible) return body;
  const toggleText = count === 0 ? t.countZero : plural(locale, count, t.count);
  return (
    <div id={anchor}>
      <div className="principle-actions">
        <button type="button" className="link-button" aria-expanded={open} aria-controls={`${id}-panel`} aria-label={`${toggleText}: ${topic}`} onClick={toggle}>
          {toggleText}
        </button>
        {children}
      </div>
      <div id={`${id}-panel`} hidden={!open}>
        {open ? body : null}
      </div>
    </div>
  );
}
