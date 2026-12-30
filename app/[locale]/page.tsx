import Link from 'next/link';
import { Blocks } from '@/components/Blocks';
import { TranslationNote } from '@/components/TranslationNote';
import { type BarItem, PrincipleBar } from '@/components/PrincipleBar';
import { SignatureBox } from '@/components/SignatureBox';
import { ManifestoText } from '@/components/ManifestoText';
import { SharePanel } from '@/components/SharePanel';
import { ShareButtons } from '@/components/ShareButtons';
import { RepositoryLink } from '@/components/RepositoryLink';
import { RichText } from '@/components/RichText';
import { Ranks } from '@/components/Ranks';
import { Cloth, Mark } from '@/components/Mark';
import { publicSiteUrl, publicSiteHost, siteMode } from '@/lib/settings';
import { purposeOpen } from '@/lib/data-processing';
import { readLeads } from '@/lib/leads';
import { resolveLocale, signableInLocale, readingMinutes, pageState } from '@/lib/view';
import { b, displayVersion, plural, formatDate, routePath } from '@/lib/i18n';
import { publicVersions, versionText } from '@/lib/content';
import { signatureCount, commentCounts } from '@/lib/participation';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = resolveLocale((await params).locale);
  const { draft, text, open, openText, thisTextOpen, liveOpenForSignature, closedVersion, canSign, versionLabel, s } = pageState(locale);
  const manifesto = text.manifesto;
  const textLocale = text.locale !== locale ? text.locale : undefined;
  // The version signed on this page: the open one, or the closed one whose text is still the current text.
  const signed = open ?? closedVersion;
  const signedText = open ? openText : closedVersion ? versionText(closedVersion, locale) : null;
  const total = signed ? signatureCount(signed.id) : 0;
  const leads = readLeads(locale);
  const suggestionsOpen = purposeOpen('suggestion', locale);
  const sameOriginal = !!open && open.contentHash === draft.digest;
  const shareText = b(s.sharing.templateManifesto, { quote: s.home.statement, manifesto: s.site.name });
  const quotes = [s.home.statement, ...manifesto.principles.map((p) => leads[p.id]).filter(Boolean)];

  const contents: BarItem[] = [
    ...manifesto.principles.map((p) => ({ anchor: p.slug, label: p.title, no: p.no })),
    ...manifesto.sections.map((section) => ({ anchor: section.anchor, label: section.title })),
    { anchor: 'signature', label: s.home.signSection },
    { anchor: 'share', label: s.home.share },
  ];

  return (
    <>
      <section className="hero shell">
        <Cloth>
          <h1 lang={textLocale}>{manifesto.title}</h1>
        </Cloth>
        <nav className="front-row" aria-label={s.home.frontRow}>
          <ol>
            {manifesto.principles.map((p) => (
              <li key={p.id}>
                <a href={`#${p.slug}`} aria-label={`${b(s.principle.prefix, { no: p.no })}${p.title}`} title={p.title}>
                  <Mark no={p.no} />
                  <span aria-hidden="true">{p.no}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {/* The ranks join the hero once the first one is full; until then the sign section shows them. */}
        {total >= 12 ? (
          <a className="hero-ranks" href="#signature">
            <Ranks count={total} trial={signed!.kind === 'trial'} />
            <span>
              <RichText text={plural(locale, total, s.signature.activeSignatures)} />
            </span>
          </a>
        ) : null}
        <div className="hero-text">
          <p className="hero-statement">{s.home.statement}</p>
          <div className="hero-side">
            <p>{canSign ? s.home.subOpen : suggestionsOpen ? s.home.subDraft : s.home.subClosed}</p>
            <div className="hero-actions">
              <a className="button large" href="#manifesto">
                {s.home.readManifesto}
              </a>
              {canSign ? (
                <a className="button secondary large" href="#signature">
                  {s.home.signManifesto}
                </a>
              ) : (
                <a className="button secondary large" href="#share">
                  {s.home.share}
                </a>
              )}
            </div>
            <RepositoryLink s={s} />
            <p className="small">
              {versionLabel} · {b(s.home.updated, { date: formatDate(draft.meta.updated, locale) })} · {plural(locale, readingMinutes(manifesto), s.home.readingTime)}
              {publicVersions().length > 1 ? (
                <>
                  {' '}
                  · <Link href={routePath(locale, '/versions')}>{s.home.versionHistory}</Link>
                </>
              ) : null}
            </p>
          </div>
        </div>
        {!draft.consistent && siteMode() === 'preview' ? (
          <p className="warning" role="note">
            <RichText text={s.home.editorWarning} />
          </p>
        ) : null}
      </section>

      <div id="manifesto" className="shell opening">
        <section aria-labelledby="intro-title" className="split">
          <h2 id="intro-title">{s.home.introTitle}</h2>
          <div>
            <TranslationNote text={text} s={s} turkishHref="/" />
            <div className="intro" lang={textLocale}>
              <Blocks blocks={manifesto.intro} />
            </div>
          </div>
        </section>

        <section aria-labelledby="overview-title" className="split">
          <div>
            <h2 id="overview-title">{s.home.overviewTitle}</h2>
            <p className="small">{s.home.overviewNote}</p>
          </div>
          <ol className="overview">
            {manifesto.principles.map((p) => (
              <li key={p.id}>
                <Mark no={p.no} />
                <div>
                  <a href={`#${p.slug}`} lang={textLocale}>
                    {p.no}. {p.title}
                  </a>
                  {leads[p.id] ? <p>{leads[p.id]}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <PrincipleBar
        items={contents}
        marksLabel={s.home.frontRow}
        contentsLabel={s.home.contents}
        openLabel={s.home.openContents}
        prefixes={Object.fromEntries(manifesto.principles.map((p) => [p.no, b(s.principle.prefix, { no: p.no })]))}
        signVersion={canSign ? open!.id : null}
        signAnchor="signature"
      />

      <ManifestoText manifesto={manifesto} locale={locale} s={s} textLocale={text.locale} commentCounts={commentCounts()} suggestionsOpen={suggestionsOpen} />

      <section id="signature" aria-label={s.home.signSection}>
        {signed && signedText && (closedVersion || thisTextOpen || (sameOriginal && !signableInLocale(signedText))) ? (
          <SignatureBox
            version={{ id: signed.id, digest: signedText.digest, trial: signed.kind === 'trial' }}
            initialCount={total}
            openInLocale={signableInLocale(signedText)}
            versionClosed={!open}
            hasSummaries
            share={{ publicSiteUrl: publicSiteUrl(), title: manifesto.title, text: shareText }}
          />
        ) : (
          <Cloth className="sign">
            <div className="shell sign-closed">
              <h2>{open && !liveOpenForSignature ? s.home.signSection : s.home.notOpenedTitle}</h2>
              {open ? (
                <>
                  <p>
                    <RichText text={b(s.home.otherVersionOpen, { version: displayVersion(open.id) })} />
                  </p>
                  <Link className="button large" href={routePath(locale, `/versions/${open.id}`)}>
                    {b(s.home.otherVersionButton, { version: displayVersion(open.id) })}
                  </Link>
                </>
              ) : (
                <>
                  <p>{s.home.notOpened}</p>
                  <ShareButtons routePath="/" publicSiteUrl={publicSiteUrl()} title={manifesto.title} text={shareText} />
                </>
              )}
            </div>
          </Cloth>
        )}
      </section>

      <div className="shell closing">
        <div id="share">
          <SharePanel
            kicker=""
            manifestoTitle={manifesto.title}
            quotes={quotes}
            routePath="/"
            publicSiteUrl={publicSiteUrl()}
            domainName={publicSiteHost()}
            versionLabel={versionLabel}
            fileName={`software-labour-manifesto-${locale}`}
          />
        </div>
        <section aria-labelledby="closing-title">
          {suggestionsOpen ? (
            <>
              <h2 id="closing-title">{s.home.closingTitle}</h2>
              <p>{s.home.closingText}</p>
              <p>
                <Link className="button secondary" href={`${routePath(locale, '/participate')}#propose`}>
                  {s.home.propose}
                </Link>
              </p>
            </>
          ) : (
            <h2 id="closing-title">{s.site.sources}</h2>
          )}
          <ul className="closing-links">
            <li>
              <Link href={routePath(locale, '/news')}>{s.home.closingNews}</Link>
            </li>
            <li>
              <Link href={routePath(locale, '/sources')}>{s.home.closingSources}</Link>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
