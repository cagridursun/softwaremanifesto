import type { MetadataRoute } from 'next';
import { notFound } from 'next/navigation';
import { currentDraft, readNews } from '@/lib/content';
import { ROUTE_SEGMENTS, enabledLocales, routePath } from '@/lib/i18n/locales';
import { publicSiteUrl, searchIndexingEnabled } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/** "principles" has no page of its own; the records page is private. */
const UNLISTED: string[] = ['principles', 'participate'];

/** Every indexable page in every published locale, with its translations. Without search indexing there is no sitemap (404). */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = publicSiteUrl();
  if (!searchIndexingEnabled() || !origin) notFound();
  const { meta } = currentDraft();
  const news = readNews().lastUpdated;
  const pages: { address: string; lastModified?: string }[] = [
    { address: '/', lastModified: meta.updated },
    ...meta.principles.map((p) => ({ address: `/principles/${p.slug}`, lastModified: meta.updated })),
    ...ROUTE_SEGMENTS.filter((segment) => !UNLISTED.includes(segment)).map((segment) => ({ address: `/${segment}`, lastModified: segment === 'news' && /^\d{4}-\d{2}-\d{2}$/.test(news) ? news : undefined })),
  ];
  const locales = enabledLocales();
  return pages.flatMap(({ address, lastModified }) => {
    const languages: Record<string, string> = Object.fromEntries(locales.map((l) => [l, origin + routePath(l, address)]));
    languages['x-default'] = origin + routePath('tr', address);
    return locales.map((locale) => ({ url: languages[locale], lastModified, alternates: { languages } }));
  });
}
