import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Blocks } from '@/components/Blocks';
import { TranslationNote } from '@/components/TranslationNote';
import { CommentPanel } from '@/components/CommentPanel';
import { Mark } from '@/components/Mark';
import { SharePanel } from '@/components/SharePanel';
import { RichText } from '@/components/RichText';
import { suggestionsPublished } from '@/lib/github';
import { PublicSuggestionLink } from '@/components/PublicSuggestionLink';
import { publicSiteUrl, publicSiteHost, repositoryUrl } from '@/lib/settings';
import { resolveLocale, pageAlternates, pageState } from '@/lib/view';
import { OG_LOCALE, b, dictionary, displayVersion, routePath } from '@/lib/i18n';
import { findPrinciple } from '@/lib/content';
import { purposeOpen } from '@/lib/data-processing';
import { readLeads } from '@/lib/leads';
import { commentCount, listComments } from '@/lib/participation';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocale(rawLocale);
  const s = dictionary(locale);
  const result = findPrinciple(slug, locale);
  if (!result) return { title: s.principle.notFound };
  const open = publicSiteUrl();
  const title = `${result.principle.no}. ${result.principle.title}`;
  const address = `/principles/${result.canonicalSlug}`;
  return {
    title: title,
    description: result.principle.digest,
    openGraph: {
      type: 'article',
      locale: OG_LOCALE[locale],
      title: `${title} · ${result.text.manifesto.title}`,
      description: result.principle.digest,
      url: open ? routePath(locale, address) : undefined,
    },
    twitter: { card: 'summary_large_image', title: title, description: result.principle.digest },
    alternates: pageAlternates(locale, address),
  };
}

export default async function PrinciplePage({ params }: Props) {
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocale(rawLocale);
  const result = findPrinciple(slug, locale);
  if (!result) notFound();
  // A request for an old address is redirected to the principle's current permanent address.
  if (slug !== result.canonicalSlug) permanentRedirect(routePath(locale, `/principles/${result.canonicalSlug}`));

  const { principle, current, versionRef, text } = result;
  const { versionLabel, s } = pageState(locale);
  const principles = text.manifesto.principles;
  const order = principles.findIndex((i) => i.id === principle.id);
  const previous = current && order > 0 ? principles[order - 1] : null;
  const next = current && order >= 0 && order < principles.length - 1 ? principles[order + 1] : null;
  const label = current ? versionLabel : b(s.label.archive, { version: displayVersion(versionRef) });
  const textLocale = text.locale !== locale ? text.locale : undefined;
  const fullText = current ? `${routePath(locale, '/')}#${principle.slug}` : routePath(locale, '/');

  // While suggestions from the form are published on GitHub, one button is enough.
  const repository = suggestionsPublished() ? null : repositoryUrl();
  const lead = current ? readLeads(locale)[principle.id] : undefined;

  return (
    <div className="shell page">
      <nav aria-label={s.principle.breadcrumb} className="breadcrumb">
        <Link href={fullText}>← {s.principle.fullText}</Link>
      </nav>

      <article className="principle principle-page" aria-labelledby="principle-title">
        <div className="principle-mark" aria-hidden="true">
          <Mark no={principle.no} />
        </div>
        <div className="principle-main">
          <p className="small">
            {current ? b(s.principle.order, { no: principle.no, total: principles.length }) : null}
            {current ? ' · ' : ''}
            {label}
          </p>
          <h1 id="principle-title" lang={textLocale}>
            <span className="visually-hidden" lang={locale}>
              {b(s.principle.prefix, { no: principle.no })}
            </span>
            {principle.title}
          </h1>
          <TranslationNote text={text} s={s} turkishHref={`/principles/${principle.slug}`} />
          {!current ? (
            <p className="form-note" role="note">
              <RichText
                text={b(s.principle.archiveNote, { version: displayVersion(versionRef) })}
                a1={(c) => <Link href={routePath(locale, `/versions/${versionRef}`)}>{c}</Link>}
                a2={(c) => <Link href={routePath(locale, '/')}>{c}</Link>}
              />
            </p>
          ) : null}
          <div className="principle-body" lang={textLocale}>
            <Blocks blocks={principle.blocks} />
          </div>
        </div>
      </article>

      {current ? (
        <nav className="principle-nav" aria-label={s.principle.otherPrinciples}>
          {[
            { item: previous, name: s.principle.previous, rel: 'prev' },
            { item: next, name: s.principle.next, rel: 'next' },
          ].map(({ item, name, rel }) =>
            item ? (
              <Link key={rel} href={routePath(locale, `/principles/${item.slug}`)} rel={rel}>
                <Mark no={item.no} />
                <span>
                  <span className="small">{name}</span>
                  <span className="principle-nav-title" lang={textLocale}>
                    {item.no}. {item.title}
                  </span>
                </span>
              </Link>
            ) : (
              <span key={rel} />
            ),
          )}
        </nav>
      ) : null}

      <div className="principle-after">
        {current ? (
          <CommentPanel
            target={`principle:${principle.id}`}
            initialComments={listComments(`principle:${principle.id}`, 3)}
            initialCount={commentCount(`principle:${principle.id}`)}
            topic={b(s.principle.topic, { no: principle.no, title: principle.title })}
          />
        ) : null}

        <div id="share">
          <SharePanel
            kicker={b(s.principle.kicker, { no: principle.no, title: principle.title })}
            shortKicker={b(s.principle.ogKicker, { no: principle.no })}
            principleNo={principle.no}
            manifestoTitle={text.manifesto.title}
            quotes={[...(lead ? [lead] : []), ...principle.sentences]}
            routePath={`/principles/${principle.slug}`}
            publicSiteUrl={publicSiteUrl()}
            domainName={publicSiteHost()}
            versionLabel={label}
            fileName={`software-labour-manifesto-${locale}-principle-${principle.no}`}
          />
        </div>

        {current && purposeOpen('suggestion', locale) ? (
          <section aria-labelledby="propose-title">
            <h2 id="propose-title">{s.principle.proposeTitle}</h2>
            <p>
              {s.principle.proposeText}
              {repository ? ` ${s.principle.proposePublic}` : null}
            </p>
            <div className="button-row">
              <Link className="button secondary" href={`${routePath(locale, '/participate')}?principle=${principle.id}#propose`}>
                {s.principle.propose}
              </Link>
              {repository ? <PublicSuggestionLink repository={repository} label={s.suggestion.github} newTab={s.site.newTab} principle={`${principle.no}. ${principle.title}`} /> : null}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
