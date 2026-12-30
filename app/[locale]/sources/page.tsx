import type { Metadata } from 'next';
import Link from 'next/link';
import { RichText } from '@/components/RichText';
import { resolveLocale, pageMetadata, pageState, siteDictionary } from '@/lib/view';
import { b, formatDate, routePath } from '@/lib/i18n';
import { readNews, readSourceNotes } from '@/lib/content';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  return pageMetadata(locale, '/sources', s.site.sources, s.sources.description);
}

export default async function SourcesPage({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const { text, s } = pageState(locale);
  const t = s.sources;
  const manifesto = text.manifesto;
  const notes = readSourceNotes(locale);
  const news = readNews(locale);

  return (
    <div className="shell page">
      <header className="page-head">
        <h1>{manifesto.sourcesTitle}</h1>
        <p className="lead">{t.intro}</p>
      </header>

      <section aria-labelledby="manifesto-sources">
        <h2 id="manifesto-sources">{t.listTitle}</h2>
        <ul className="ruled-list">
          {manifesto.sources.map((source) => {
            const note = notes.notes[source.address];
            const lang = note?.textLocale && note.textLocale !== locale ? note.textLocale : undefined;
            return (
              <li key={source.address}>
                <article className="entry">
                  <div className="entry-meta">
                    <p>
                      <strong>{note ? (notes.kinds[note.kind] ?? note.kind) : t.kindMissing}</strong>
                    </p>
                    {note?.topic ? <p lang={lang}>{note.topic}</p> : null}
                  </div>
                  <div className="entry-main">
                    <h3>
                      <a href={source.address} rel="noopener noreferrer">
                        {source.label}
                      </a>
                    </h3>
                    {note?.note ? <p lang={lang}>{note.note}</p> : null}
                    {note?.limit ? (
                      <p className="small" lang={lang}>
                        <strong lang={locale}>{s.news.scopeNote}</strong> {note.limit}
                      </p>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="method" className="split" aria-labelledby="method-title">
        <h2 id="method-title">{t.methodTitle}</h2>
        <div>
          <p>{t.method1}</p>
          <ul>
            {[t.item1, t.item2, t.item3, t.item4].map((item) => (
              <li key={item}>
                <RichText text={item} />
              </li>
            ))}
          </ul>
          <p>{t.method2}</p>
          <p>
            <RichText text={b(t.newsNote, { date: formatDate(news.lastUpdated, locale) })} a={(c) => <Link href={routePath(locale, '/news')}>{c}</Link>} />
          </p>
        </div>
      </section>
    </div>
  );
}
