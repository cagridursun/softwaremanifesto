'use client';

import { usePathname } from 'next/navigation';
import { LOCALE_NAMES, type Locale, routePath, splitLocalePath } from '@/lib/i18n/locales';
import { Flag } from './Flag';

/**
 * Language list with flags at the top of every page and in the footer. Links to the same page in
 * the other locales; the choice lives in the URL, with no cookie and no guessing from the browser.
 */
export function LanguageSwitcher({ locale, locales, label, className = '' }: { locale: Locale; locales: Locale[]; label: string; className?: string }) {
  const { rest } = splitLocalePath(usePathname() ?? '/');
  if (locales.length < 2) return null;
  return (
    <nav className={`languages ${className}`.trim()} aria-label={label}>
      <ul>
        {locales.map((l) => (
          <li key={l}>
            {/* Full page navigation: <html lang> and the dictionary are loaded together with the new locale. */}
            <a href={routePath(l, rest)} lang={l} hrefLang={l} aria-label={`${LOCALE_NAMES[l]} (${l.toUpperCase()})`} aria-current={l === locale ? 'true' : undefined}>
              <Flag locale={l} />
              <span className="language-name">{LOCALE_NAMES[l]}</span>
              <span className="language-code">{l.toUpperCase()}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
