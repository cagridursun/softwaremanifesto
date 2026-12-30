import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/special-gothic/wdth.css';
import '@fontsource/special-gothic-condensed-one/400.css';
import '../globals.css';
import { ParticipationProvider } from '@/components/ParticipationProvider';
import { BackToTop } from '@/components/BackToTop';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { searchIndexingEnabled, publicSiteUrl } from '@/lib/settings';
import { resolveLocale, manifestoSummary, pageAlternates, pageState } from '@/lib/view';
import { OG_LOCALE, clientDictionary, routePath } from '@/lib/i18n';
import { noticeSummary, purposeOpen } from '@/lib/data-processing';

// Content, counters and settings are read at request time, so every page is rendered per request.
export const dynamic = 'force-dynamic';

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const { text, s } = pageState(locale);
  const open = publicSiteUrl();
  const dir = searchIndexingEnabled();
  const description = manifestoSummary(text.manifesto).digest;
  return {
    metadataBase: open ? new URL(open) : undefined,
    title: { default: text.manifesto.title, template: `%s · ${s.site.name}` },
    description: description,
    applicationName: s.site.name,
    // The draft preview is closed to search engine indexing by default.
    robots: dir ? { index: true, follow: true } : { index: false, follow: false, nocache: true },
    openGraph: {
      type: 'website',
      locale: OG_LOCALE[locale],
      siteName: s.site.name,
      title: text.manifesto.title,
      description: description,
      url: open ? routePath(locale, '/') : undefined,
    },
    twitter: { card: 'summary_large_image', title: text.manifesto.title, description: description },
    alternates: pageAlternates(locale, '/'),
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#EDF1F4' },
    { media: '(prefers-color-scheme: dark)', color: '#101B4D' },
  ],
  colorScheme: 'light dark',
};

export default async function RootLayout({ children, params }: Props) {
  const locale = resolveLocale((await params).locale);
  const { s } = pageState(locale);
  const participationOpen = (['signature', 'suggestion', 'comment'] as const).some((purpose) => purposeOpen(purpose, locale));
  return (
    <html lang={locale}>
      <body>
        <ParticipationProvider locale={locale} dictionary={clientDictionary(s)} notice={noticeSummary(locale)}>
          <SiteHeader locale={locale} s={s} participationOpen={participationOpen} />
          <main id="content" tabIndex={-1}>
            {children}
          </main>
          <SiteFooter locale={locale} s={s} />
          <BackToTop />
        </ParticipationProvider>
      </body>
    </html>
  );
}
