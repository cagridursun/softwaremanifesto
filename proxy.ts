import { type NextRequest, NextResponse } from 'next/server';
import { strictTransportSecurity } from '@/lib/site-address';
import { DEFAULT_LOCALE, isLocale, toInternalPath } from '@/lib/i18n/locales';

const INTERNAL_MARK = 'x-slm-internal-rewrite';
// A value only this process knows: a client cannot forge the marker of an already rewritten request.
const INTERNAL_TOKEN = crypto.randomUUID();
const LOCALE_HEADER = 'x-slm-locale';
const NONCE_HEADER = 'x-nonce';

/**
 * Content security policy of a page. Only scripts carrying this response's nonce run, so injected markup
 * cannot execute anything. Next.js reads the nonce from the request header and adds it to its own scripts;
 * an own inline script takes it from the "x-nonce" request header. The development server needs eval and
 * inline scripts. API and static responses get their headers from next.config.ts.
 */
function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    `script-src 'self' ${isDev ? "'unsafe-inline' 'unsafe-eval'" : `'nonce-${nonce}'`}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

/** Headers with these names sent by a client are discarded; only this layer sets them. */
function requestHeaders(request: NextRequest, locale: string, nonce: string, policy: string): Headers {
  const headers = new Headers(request.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set('content-security-policy', policy);
  headers.set(LOCALE_HEADER, locale);
  headers.set(INTERNAL_MARK, INTERNAL_TOKEN);
  return headers;
}

/**
 * Locale routing. Turkish is the source language and has no URL prefix: "/gundem" is served by
 * app/[locale]/news with locale "tr". Other locales live under "/en", "/es", "/fr", "/nl", "/de".
 * Public path segments can differ per locale (see PUBLIC_SEGMENTS) and are mapped to the internal
 * route here. The visitor's language is never guessed from the browser: no cookie, no redirect.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // A rewritten request can pass through this layer a second time; let it through unchanged.
  if (request.headers.get(INTERNAL_MARK) === INTERNAL_TOKEN) return NextResponse.next();

  const first = pathname.split('/')[1] ?? '';
  if (first === DEFAULT_LOCALE && !pathname.endsWith('/opengraph-image')) {
    // "/tr/..." is not a public address; send it to the prefix-less permanent URL.
    const target = request.nextUrl.clone();
    // Repeated slashes are collapsed: "//host" at the start of a Location header would lead to another site.
    target.pathname = pathname.slice(DEFAULT_LOCALE.length + 1).replace(/^[/\\]+/, '/') || '/';
    return NextResponse.redirect(target, 308);
  }

  const locale = isLocale(first) ? first : DEFAULT_LOCALE;
  const rest = isLocale(first) ? pathname.slice(first.length + 1) || '/' : pathname;
  const internal = toInternalPath(locale, rest);
  const target = request.nextUrl.clone();
  target.pathname = `/${locale}${internal === '/' ? '' : internal}`;
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const policy = contentSecurityPolicy(nonce);
  const response = NextResponse.rewrite(target, { request: { headers: requestHeaders(request, locale, nonce, policy) } });
  response.headers.set('Content-Security-Policy', policy);
  if (strictTransportSecurity()) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export const config = {
  // API routes, Next internals, robots.txt and static files are not routed by locale.
  // Dotted version ids such as "1.0" are page URLs, so only known file extensions are excluded.
  matcher: ['/((?!api/|_next/|robots\\.txt|.*\\.(?:ico|png|jpe?g|gif|svg|webp|css|js|map|txt|xml|woff2?)$).*)'],
};
