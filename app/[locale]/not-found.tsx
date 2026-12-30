import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { DEFAULT_LOCALE, isLocale, enabledLocales, dictionary, routePath } from '@/lib/i18n';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The 404 page receives no route params; it reads the locale from the request header set by the proxy. */
export default async function NotFoundPage() {
  const declared = (await headers()).get('x-slm-locale');
  const locale = isLocale(declared) && enabledLocales().includes(declared) ? declared : DEFAULT_LOCALE;
  const s = dictionary(locale);
  const t = s.notFound;
  return (
    <div className="shell page not-found" lang={locale}>
      <title>{`${t.pageTitle} · ${s.site.name}`}</title>
      <h1>{t.title}</h1>
      <p className="lead">{t.text}</p>
      <div className="button-row">
        <Link className="button" href={routePath(locale, '/')}>
          {t.manifesto}
        </Link>
        <Link className="button secondary" href={routePath(locale, '/versions')}>
          {t.versions}
        </Link>
      </div>
    </div>
  );
}
