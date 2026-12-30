import { publicSiteHost } from '@/lib/settings';
import { resolveLocale, pageState } from '@/lib/view';
import { OG_SIZE, ogCard } from '@/lib/og';

export const dynamic = 'force-dynamic';
export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Manifesto';

export default async function OgImage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = resolveLocale((await params).locale);
  const { text, versionLabel, s } = pageState(locale);
  return ogCard({
    title: text.manifesto.title,
    label: versionLabel,
    domainName: publicSiteHost(),
    siteName: s.site.name,
  });
}
