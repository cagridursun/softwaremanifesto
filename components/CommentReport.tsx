'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useParticipation } from './ParticipationProvider';

const NOTE_REQUIRED = ['illegal', 'other'];

/** Report a comment to the editor. No name, account or cookie is involved. */
export function CommentReport({ id: commentId, label }: { id: string; label: string }) {
  const { s, locale } = useParticipation();
  const t = s.comments;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const doneNote = useRef<HTMLParagraphElement>(null);
  const reasons = [
    ['personal-data', t.reasonPersonalData],
    ['harassment', t.reasonHarassment],
    ['illegal', t.reasonIllegal],
    ['spam', t.reasonSpam],
    ['other', t.reasonOther],
  ];

  useEffect(() => {
    if (open) form.current?.querySelector('input')?.focus();
  }, [open]);
  useEffect(() => {
    if (done) doneNote.current?.focus();
  }, [done]);

  const close = () => {
    setOpen(false);
    setError('');
    setTimeout(() => trigger.current?.focus(), 0);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!reason) return setError(t.reportReasonError);
    if (NOTE_REQUIRED.includes(reason) && !note.trim()) return setError(t.reportNoteError);
    setError('');
    setPending(true);
    try {
      const reply = await fetch('/api/comment/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Locale': locale },
        body: JSON.stringify({ id: commentId, reason, note: note.trim() || undefined }),
      });
      if (reply.ok) setDone(true);
      else setError((await reply.json()).error ?? s.error.generic);
    } catch {
      setError(s.error.network);
    }
    setPending(false);
  };

  if (done) {
    return (
      <p className="small" ref={doneNote} tabIndex={-1}>
        {t.reportDone}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" className="link-button" ref={trigger} aria-label={label} onClick={() => setOpen(true)}>
        {t.report}
      </button>
    );
  }
  return (
    <form className="report-form" onSubmit={send} ref={form} noValidate>
      <fieldset className="choice-group">
        <legend>{t.reportTitle}</legend>
        {reasons.map(([value, name]) => (
          <label key={value} className="choice">
            <input type="radio" name={`${id}-reason`} value={value} checked={reason === value} onChange={() => setReason(value)} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-note`}>{t.reportNote}</label>
        <textarea id={`${id}-note`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-hint`} />
        <p className="small" id={`${id}-hint`}>
          {t.reportNoteHint}
        </p>
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="small">{t.reportDeclaration}</p>
      <div className="button-row">
        <button type="submit" className="button button-small" aria-disabled={pending || undefined}>
          {t.reportSend}
        </button>
        <button type="button" className="button secondary button-small" onClick={close}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
