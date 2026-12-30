/**
 * Locales offered by the site. Turkish is the source language and is served without a URL prefix;
 * every other locale lives under its own prefix (/en, /es, /fr, /nl, /de).
 */
export const LOCALES = ['tr', 'en', 'es', 'fr', 'nl', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'tr';

export const LOCALE_NAMES: Record<Locale, string> = {
  tr: 'Türkçe',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  nl: 'Nederlands',
  de: 'Deutsch',
};

/** BCP 47 tags used for date and number formatting. */
export const INTL_LOCALE: Record<Locale, string> = { tr: 'tr-TR', en: 'en-GB', es: 'es-ES', fr: 'fr-FR', nl: 'nl-NL', de: 'de-DE' };

/** Open Graph `og:locale` values. */
export const OG_LOCALE: Record<Locale, string> = { tr: 'tr_TR', en: 'en_GB', es: 'es_ES', fr: 'fr_FR', nl: 'nl_NL', de: 'de_DE' };

/** Internal route segments (the folder names under app/[locale]). */
export const ROUTE_SEGMENTS = ['principles', 'versions', 'participate', 'privacy', 'news', 'sources', 'terms', 'contact'] as const;
export type RouteSegment = (typeof ROUTE_SEGMENTS)[number];

/**
 * Public URL segment of each route per locale. Code always works with the internal (English)
 * segment; `routePath` localizes it and the proxy maps it back. A locale without an entry uses
 * the internal names. Changing an entry changes public URLs, so treat these as permanent.
 */
export const PUBLIC_SEGMENTS: Partial<Record<Locale, Record<RouteSegment, string>>> = {
  tr: { principles: 'ilkeler', versions: 'surumler', participate: 'katilim', privacy: 'gizlilik', news: 'gundem', sources: 'kaynaklar', terms: 'kosullar', contact: 'iletisim' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Locales that are actually published. Narrow it with SITE_LOCALES (e.g. "tr,en,de"); Turkish is
 * always on. Use it in production to publish only locales whose translations have been reviewed.
 */
export function enabledLocales(): Locale[] {
  const raw = (process.env.SITE_LOCALES || '').trim();
  if (!raw) return [...LOCALES];
  const selected = raw
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(isLocale);
  return LOCALES.filter((d) => d === DEFAULT_LOCALE || selected.includes(d));
}

function mapFirstSegment(path: string, map: (segment: string) => string): string {
  const match = /^\/([^/?#]+)(.*)$/.exec(path);
  return match ? `/${map(match[1])}${match[2]}` : path;
}

/** Internal path → public path of a locale, without the locale prefix: "/news" → "/gundem" for Turkish. */
export function toPublicPath(locale: Locale, internalPath: string): string {
  const names = PUBLIC_SEGMENTS[locale];
  if (!names) return internalPath;
  return mapFirstSegment(internalPath, (segment) => names[segment as RouteSegment] ?? segment);
}

/** Public path of a locale → internal path: "/gundem" → "/news" for Turkish. Internal names are accepted too. */
export function toInternalPath(locale: Locale, publicPath: string): string {
  const names = PUBLIC_SEGMENTS[locale];
  if (!names) return publicPath;
  const reverse = Object.fromEntries(Object.entries(names).map(([internal, pub]) => [pub, internal]));
  return mapFirstSegment(publicPath, (segment) => reverse[segment] ?? segment);
}

/**
 * Public, locale-prefixed URL for an internal path:
 * routePath('en', '/news') → "/en/news", routePath('tr', '/news') → "/gundem".
 */
export function routePath(locale: Locale, internalPath = '/'): string {
  const clean = internalPath.startsWith('/') ? internalPath : `/${internalPath}`;
  const localized = toPublicPath(locale, clean);
  if (locale === DEFAULT_LOCALE) return localized;
  return localized === '/' ? `/${locale}` : `/${locale}${localized}`;
}

/** Splits a browser URL path into its locale and internal path: "/gundem" → { locale: 'tr', rest: '/news' }. */
export function splitLocalePath(pathname: string): { locale: Locale; rest: string } {
  const parts = pathname.split('/');
  const first = parts[1] ?? '';
  if (isLocale(first)) {
    const rest = `/${parts.slice(2).join('/')}`.replace(/(.)\/$/, '$1');
    return { locale: first, rest: toInternalPath(first, rest) };
  }
  return { locale: DEFAULT_LOCALE, rest: toInternalPath(DEFAULT_LOCALE, pathname || '/') };
}
