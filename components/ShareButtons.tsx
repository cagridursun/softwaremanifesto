'use client';

import { useEffect, useState } from 'react';
import { b } from '@/lib/i18n/format';
import { useParticipation } from './ParticipationProvider';

type Props = {
  /** Internal path of the shared page: "/" or "/principles/<slug>". */
  routePath: string;
  /** The real HTTPS origin when PUBLIC_SITE_URL is set; otherwise null and only the link can be copied. */
  publicSiteUrl: string | null;
  title: string;
  text: string;
};

/** The short way to share. Every post is completed by the visitor; nothing is loaded from the platforms. */
export function ShareButtons({ routePath, publicSiteUrl, title, text }: Props) {
  const { s, y } = useParticipation();
  const t = s.sharing;
  const [message, setMessage] = useState('');
  const [selectable, setSelectable] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const shareUrl = publicSiteUrl ? `${publicSiteUrl}${y(routePath)}` : null;

  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  const copyLink = async () => {
    // Without a public address the local URL is only copied to the clipboard; it is never sent to a platform.
    const address = shareUrl ?? `${window.location.origin}${y(routePath)}`;
    try {
      await navigator.clipboard.writeText(address);
      setSelectable(null);
      setMessage(shareUrl ? t.msgLink : t.msgLocal);
    } catch {
      setSelectable(address);
      setMessage(t.msgNoClipboard);
    }
  };

  const openWindow = (address: string, platform: string) => {
    window.open(address, '_blank', 'noopener,noreferrer,width=640,height=720');
    setMessage(b(t.msgWindow, { platform }));
  };

  const shareOnDevice = async () => {
    if (!shareUrl) return;
    try {
      await navigator.share({ title, text, url: shareUrl });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage(t.msgMenuFailed);
    }
  };

  return (
    <div className="share-buttons">
      <div className="button-row">
        {shareUrl && canShare ? (
          <button type="button" className="button share-device" onClick={shareOnDevice}>
            {t.shareMenu}
          </button>
        ) : null}
        <button type="button" className="button secondary" onClick={copyLink}>
          {t.copyLink}
        </button>
        {shareUrl ? (
          <>
            <button type="button" className="button secondary" onClick={() => openWindow(`https://x.com/intent/post?${new URLSearchParams({ text, url: shareUrl })}`, 'X')}>
              {t.shareOnX}
            </button>
            <button type="button" className="button secondary" onClick={() => openWindow(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`, 'LinkedIn')}>
              {t.shareOnLinkedIn}
            </button>
          </>
        ) : null}
      </div>
      {selectable ? (
        <label className="field">
          <span className="field-label">{t.selectable}</span>
          <input type="text" readOnly value={selectable} onFocus={(event) => event.target.select()} />
        </label>
      ) : null}
      <p className="status-message" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
