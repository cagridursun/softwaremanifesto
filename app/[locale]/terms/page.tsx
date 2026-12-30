import type { Metadata } from 'next';
import Link from 'next/link';
import { RichText } from '@/components/RichText';
import { resolveLocale, pageMetadata, siteDictionary } from '@/lib/view';
import { b, formatDate, routePath } from '@/lib/i18n';

/** Date of the current wording; change it together with the `terms` texts. */
const UPDATED = '2026-12-30';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = siteDictionary(locale).terms;
  return pageMetadata(locale, '/terms', t.title, t.description);
}

export default async function TermsPage({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const t = siteDictionary(locale).terms;
  return (
    <div className="shell page">
      <header className="page-head">
        <h1>{t.title}</h1>
        <p className="lead">{t.description}</p>
      </header>
      {t.items.map((item, i) => (
        <section key={i} className="split" aria-labelledby={`term-${i}`}>
          <h2 id={`term-${i}`}>{item.q}</h2>
          <p>
            <RichText text={item.a} a={(c) => <Link href={routePath(locale, '/contact')}>{c}</Link>} a1={(c) => <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener noreferrer">{c}</a>} />
          </p>
        </section>
      ))}
      <p className="small">{b(t.updated, { date: formatDate(UPDATED, locale) })}</p>
    </div>
  );
}
