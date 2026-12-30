import { type Locale, type Dictionary, b, formatDate } from '@/lib/i18n';
import type { News, NewsEntry } from '@/lib/content';

/** News or research entry in a ruled list: kind, publisher and date beside title, summary and original link. */
export function NewsCard({ record, news, locale, s }: { record: NewsEntry; news: News; locale: Locale; s: Dictionary }) {
  // An entry without a translation is shown in Turkish; its language is marked for screen readers.
  const lang = record.textLocale && record.textLocale !== locale ? record.textLocale : undefined;
  return (
    <article className="entry">
      <div className="entry-meta">
        <p>
          <strong>{news.kinds[record.kind].name}</strong>
        </p>
        <p>{record.publisher}</p>
        <p>
          <time dateTime={record.date}>{formatDate(record.date, locale)}</time>
        </p>
      </div>
      <div className="entry-main">
        <h2 lang={lang}>
          <a href={record.link} rel="noopener noreferrer">
            {record.title}
          </a>
        </h2>
        <p lang={lang}>{record.digest}</p>
        {record.limit ? (
          <p className="small" lang={lang}>
            <strong lang={locale}>{s.news.scopeNote}</strong> {record.limit}
          </p>
        ) : null}
        <p className="small">
          {record.topics.map((topic) => news.topics[topic]).join(', ')} ·{' '}
          <a href={record.link} rel="noopener noreferrer" aria-label={b(s.news.openSource, { title: record.title, publisher: record.publisher })}>
            {s.news.goToSource}
          </a>
        </p>
      </div>
    </article>
  );
}
