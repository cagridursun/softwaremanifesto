import { notFound } from 'next/navigation';
import { publicSiteHost } from '@/lib/settings';
import { resolveLocale, pageState } from '@/lib/view';
import { b, displayVersion } from '@/lib/i18n';
import { findPrinciple } from '@/lib/content';
import { OG_SIZE, ogCard } from '@/lib/og';

export const dynamic = 'force-dynamic';
export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Manifesto';

export default async function OgImage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocale(rawLocale);
  const result = findPrinciple(slug, locale);
  if (!result) notFound();
  const { versionLabel, s } = pageState(locale);
  return ogCard({
    kicker: b(s.principle.ogKicker, { no: result.principle.no }),
    principleNo: result.principle.no,
    title: result.principle.title,
    label: result.current ? versionLabel : b(s.label.archive, { version: displayVersion(result.versionRef) }),
    domainName: publicSiteHost(),
    siteName: s.site.name,
  });
}
