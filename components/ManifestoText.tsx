import Link from 'next/link';
import { type Locale, type Dictionary, b, routePath } from '@/lib/i18n';
import type { Manifesto } from '@/lib/content';
import { Blocks } from './Blocks';
import { CommentPanel } from './CommentPanel';
import { Mark } from './Mark';

type Props = {
  manifesto: Manifesto;
  locale: Locale;
  s: Dictionary;
  /** Actual language of the text; when there is no translation the Turkish text is shown and marked. */
  textLocale: Locale;
  /** When given, each principle gets its comments, propose and share actions (current text only). */
  commentCounts?: Record<string, number>;
  suggestionsOpen?: boolean;
};

/** Principles, the individual signature text and the company commitments. The text comes from the Markdown source. */
export function ManifestoText({ manifesto, locale, s, textLocale, commentCounts, suggestionsOpen }: Props) {
  const lang = textLocale !== locale ? textLocale : undefined;
  return (
    <div className="manifesto-text shell">
      <section id="principles" aria-label={s.home.fullTextTitle} lang={lang}>
        {manifesto.principles.map((principle) => {
          const page = routePath(locale, `/principles/${principle.slug}`);
          return (
            <article key={principle.id} id={principle.slug} className="principle" aria-labelledby={`${principle.slug}-title`}>
              <div className="principle-mark" aria-hidden="true">
                <Mark no={principle.no} />
                <span>{principle.no}</span>
              </div>
              <div className="principle-main">
                <h2 id={`${principle.slug}-title`}>
                  <span className="visually-hidden" lang={locale}>
                    {b(s.principle.prefix, { no: principle.no })}
                  </span>
                  {commentCounts ? <Link href={page}>{principle.title}</Link> : principle.title}
                </h2>
                <div className="principle-body">
                  <Blocks blocks={principle.blocks} />
                </div>
                {commentCounts ? (
                  <div lang={locale} className="principle-foot">
                    <CommentPanel
                      collapsible
                      anchor={`${principle.slug}-comments`}
                      target={`principle:${principle.id}`}
                      initialCount={commentCounts[`principle:${principle.id}`] ?? 0}
                      topic={b(s.principle.topic, { no: principle.no, title: principle.title })}
                    >
                      {suggestionsOpen ? (
                        <Link href={`${routePath(locale, '/participate')}?principle=${principle.id}#propose`} aria-label={b(s.principle.proposeLabel, { no: principle.no })}>
                          {s.principle.propose}
                        </Link>
                      ) : null}
                      <Link href={`${page}#share`} aria-label={b(s.principle.shareLabel, { no: principle.no })}>
                        {s.principle.share}
                      </Link>
                    </CommentPanel>
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      {manifesto.sections.map((section) => (
        <section key={section.id} id={section.anchor} className={`pledge pledge-${section.id}`} aria-labelledby={`${section.anchor}-title`} lang={lang}>
          <h2 id={`${section.anchor}-title`}>{section.title}</h2>
          <div className="pledge-body">
            <Blocks blocks={section.blocks} />
          </div>
        </section>
      ))}
    </div>
  );
}
