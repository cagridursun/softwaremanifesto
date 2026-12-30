import Link from 'next/link';
import type { Dictionary } from '@/lib/i18n';
import type { LocalizedText } from '@/lib/content';

/**
 * Tells a visitor reading a translation what state the text is in: translated, stale or missing.
 * Not shown on Turkish pages. The source text is always the Turkish one.
 */
export function TranslationNote({ text, s, turkishHref }: { text: LocalizedText; s: Dictionary; turkishHref: string }) {
  if (text.status === 'original') return null;
  const message = text.status === 'current' ? s.translation.note : text.status === 'missing' ? s.translation.missing : s.translation.stale;
  return (
    <p className={`translation-note ${text.status === 'current' ? '' : 'translation-warning'}`} role="note">
      {message}{' '}
      <Link href={turkishHref} hrefLang="tr">
        {s.translation.readTurkish}
      </Link>
    </p>
  );
}
