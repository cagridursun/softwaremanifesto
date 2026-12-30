import type { MetadataRoute } from 'next';
import { searchIndexingEnabled, publicSiteUrl, siteMode } from '@/lib/settings';
import { enabledLocales, routePath } from '@/lib/i18n/locales';

export const dynamic = 'force-dynamic';

/**
 * The preview is closed to every crawler. A live site with SEARCH_INDEXING off can still be fetched, so that
 * shared links get a preview; its pages carry a noindex tag, which crawlers can only see if they may read them.
 * Record management and the API stay closed in every locale.
 */
export default function robots(): MetadataRoute.Robots {
  if (!searchIndexingEnabled() && siteMode() === 'preview') {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  const closed = enabledLocales().flatMap((locale) => [routePath(locale, '/participate'), `${routePath(locale, '/versions')}/`]);
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...closed, '/api/'] }],
    host: publicSiteUrl() ?? undefined,
    sitemap: searchIndexingEnabled() ? `${publicSiteUrl()}/sitemap.xml` : undefined,
  };
}
