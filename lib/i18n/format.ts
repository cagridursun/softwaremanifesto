import { type Locale, INTL_LOCALE } from './locales';

export type PluralForms = { one: string; other: string };

/** Fills "{name}" placeholders: b('Version {version}', { version: '1.0' }). */
export function b(template: string, value: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in value ? String(value[key]) : whole));
}

export function formatNumber(count: number, locale: Locale = 'tr'): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(count);
}

/** Picks the singular or plural form and replaces {n} with the number formatted for the locale. */
export function plural(locale: Locale, n: number, format: PluralForms, value: Record<string, string | number> = {}): string {
  const singular = locale === 'fr' ? n < 2 : n === 1;
  return b(singular ? format.one : format.other, { n: formatNumber(n, locale), ...value });
}

/**
 * "2026-10" → "October 2026"; "2026-03-17" or an ISO timestamp → "17 March 2026" (in the locale).
 * When the source gives only a month, month precision is kept and no day is invented.
 */
export function formatDate(value: string | null | undefined, locale: Locale = 'tr'): string {
  if (!value) return '';
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(value);
  if (!match) return value;
  const [, year, month, days] = match;
  if (!month) return year;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, days ? Number(days) : 1));
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], days ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** Version ids carry an internal suffix ("1.0-draft", "1.0-trial"); readers only see the number. */
export function displayVersion(id: string): string {
  return id.replace(/-(draft|trial)$/, '');
}
