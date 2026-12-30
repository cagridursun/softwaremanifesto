'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useParticipation } from './ParticipationProvider';
import { RichText } from './RichText';

/** The recovery code, shown once where the first record was made. The server keeps only a hash of it. */
export function RecoveryCode({ code }: { code: string }) {
  const { s, y } = useParticipation();
  const t = s.code;
  const [message, setMessage] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setMessage(t.copied);
    } catch {
      setMessage(t.copyFailed);
    }
  };

  const download = () => {
    const address = URL.createObjectURL(new Blob([`${s.site.name}\n${t.label}: ${code}\n${t.warning}\n`], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = address;
    a.download = t.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(address), 2000);
  };

  return (
    <div className="recovery-code" role="group" aria-label={t.title}>
      <p className="recovery-title">{t.title}</p>
      <output className="code-box" aria-label={t.label}>
        {code}
      </output>
      <p className="small">
        <RichText text={t.description} a={(c) => <Link href={y('/participate')}>{c}</Link>} /> {t.warning}
      </p>
      <div className="button-row">
        <button type="button" className="button secondary button-small" onClick={copy}>
          {t.copyText}
        </button>
        <button type="button" className="button secondary button-small" onClick={download}>
          {t.download}
        </button>
      </div>
      <p className="status-message" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
