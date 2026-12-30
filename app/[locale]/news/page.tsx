import type { Metadata } from 'next';
import Link from 'next/link';
import { NewsCard } from '@/components/NewsCard';
import { RichText } from '@/components/RichText';
import { resolveLocale, pageMetadata, siteDictionary } from '@/lib/view';
import { b, plural, formatDate, routePath } from '@/lib/i18n';
import { readNews } from '@/lib/content';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string | string[]; topic?: string | string[] }> };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  return pageMetadata(locale, '/news', s.news.title, s.news.description);
}

export default async function NewsPage({ params, searchParams }: Props) {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  const t = s.news;
  const query = await searchParams;
  const news = readNews(locale);
  // Filter values are validated on the server; an unknown value is treated as no filter.
  const kind = one(query.kind) in news.kinds ? one(query.kind) : '';
  const topic = one(query.topic) in news.topics ? one(query.topic) : '';
  const records = news.records.filter((k) => (!kind || k.kind === kind) && (!topic || k.topics.includes(topic)));
  const address = (nextKind: string, nextTopic: string) => {
    const p = new URLSearchParams();
    if (nextKind) p.set('kind', nextKind);
    if (nextTopic) p.set('topic', nextTopic);
    const q = p.toString();
    return q ? `${routePath(locale, '/news')}?${q}` : routePath(locale, '/news');
  };
  const usedKinds = Object.keys(news.kinds).filter((x) => news.records.some((k) => k.kind === x));
  const selection = [kind && news.kinds[kind].name, topic && news.topics[topic]].filter(Boolean).join(' + ');

  return (
    <div className="shell page">
      <header className="page-head">
      <h1>{t.title}</h1>
      <p className="lead">{t.intro}</p>
      <p className="small">
        <time dateTime={news.lastUpdated}>{b(t.lastUpdated, { date: formatDate(news.lastUpdated, locale) })}</time> ·{' '}
        <RichText text={t.method} a={(c) => <Link href={`${routePath(locale, '/sources')}#method`}>{c}</Link>} />
      </p>
      </header>

      <div className="filters">
        <nav aria-label={t.byKind} className="filter">
          <span className="filter-name" aria-hidden="true">
            {t.kind}
          </span>
          <ul>
            <li>
              <Link href={address('', topic)} aria-current={!kind ? 'true' : undefined} className="filter-link">
                {t.all}
              </Link>
            </li>
            {usedKinds.map((x) => (
              <li key={x}>
                <Link href={address(x, topic)} aria-current={kind === x ? 'true' : undefined} className="filter-link">
                  {news.kinds[x].name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={t.byTopic} className="filter">
          <span className="filter-name" aria-hidden="true">
            {t.topic}
          </span>
          <ul>
            <li>
              <Link href={address(kind, '')} aria-current={!topic ? 'true' : undefined} className="filter-link">
                {t.all}
              </Link>
            </li>
            {Object.entries(news.topics).map(([key, name]) => (
              <li key={key}>
                <Link href={address(kind, key)} aria-current={topic === key ? 'true' : undefined} className="filter-link">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <p role="status" aria-live="polite" className="result-count">
        {records.length ? `${plural(locale, records.length, t.result)}${selection ? ` · ${selection}` : ''}.` : t.empty}
      </p>

      {records.length ? (
        <ul className="ruled-list">
          {records.map((record) => (
            <li key={record.id}>
              <NewsCard record={record} news={news} locale={locale} s={s} />
            </li>
          ))}
        </ul>
      ) : (
        <div>
          <p>
            <RichText text={t.emptyDescription} />
          </p>
          <p>
            <Link className="button secondary" href={routePath(locale, '/news')}>
              {t.clear}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
