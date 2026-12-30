import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Blocks } from '@/components/Blocks';
import { TranslationNote } from '@/components/TranslationNote';
import { SignatureBox } from '@/components/SignatureBox';
import { ManifestoText } from '@/components/ManifestoText';
import { publicSiteUrl } from '@/lib/settings';
import { RichText } from '@/components/RichText';
import { pageMetadata, resolveLocale, signableInLocale, statusName } from '@/lib/view';
import { b, dictionary, displayVersion, formatDate, routePath } from '@/lib/i18n';
import { currentDraft, isOpenForSignature, versionOpenForSignature, versionStatus, getVersion, versionText, draftText, publicVersions } from '@/lib/content';
import { signatureCount } from '@/lib/participation';

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, id } = await params;
  const locale = resolveLocale(rawLocale);
  const s = dictionary(locale);
  const version = getVersion(id);
  if (!version) return { title: s.versions.notFound };
  return {
    ...pageMetadata(
      locale,
      `/versions/${version.id}`,
      b(s.versions.version, { version: displayVersion(version.id) }),
      b(s.versions.metaDescription, { title: versionText(version, locale).manifesto.title, version: displayVersion(version.id) }),
    ),
    // Archive copies duplicate the main text; they are not indexed.
    robots: { index: false, follow: true },
  };
}

export default async function VersionPage({ params }: Props) {
  const { locale: rawLocale, id } = await params;
  const locale = resolveLocale(rawLocale);
  const s = dictionary(locale);
  const t = s.versions;
  const version = getVersion(id);
  if (!version) notFound();
  // The draft a signable version was opened from is the same text; there is one address for it.
  const twin = version.kind === 'draft' ? versionOpenForSignature() : null;
  if (twin?.kind === 'open-for-signature' && twin.contentHash === version.contentHash) redirect(routePath(locale, `/versions/${twin.id}`));
  if (!publicVersions().some((v) => v.id === version.id)) notFound();
  const text = versionText(version, locale);
  const draft = currentDraft();
  const status = versionStatus(version, draft.meta.id);
  const open = isOpenForSignature(version);
  const currentOpen = versionOpenForSignature();
  const isCurrentText = version.contentHash === draft.digest && draftText(draft, locale).digest === text.digest;
  const shown = displayVersion(version.id);
  const textLocale = text.locale !== locale ? text.locale : undefined;

  return (
    <>
      <div className="shell page version-head">
        <nav aria-label={s.principle.breadcrumb} className="breadcrumb">
          <Link href={routePath(locale, '/versions')}>{t.breadcrumb}</Link>
        </nav>
        <header className="page-head">
          <h1 lang={textLocale}>{text.manifesto.title}</h1>
          <p>
            <strong>{b(t.version, { version: shown })}</strong> · {statusName(s, status)} · {version.openedAt ? b(t.opened, { date: formatDate(version.openedAt, locale) }) : formatDate(version.date, locale)}
          </p>
          <TranslationNote text={text} s={s} turkishHref={`/versions/${version.id}`} />
          <p className="form-note" role="note">
            <RichText text={b(t.copy, { version: shown, digest: text.digest.replace('sha256:', '').slice(0, 16) })} />{' '}
            <RichText text={isCurrentText ? t.same : t.different} a={(c) => <Link href={routePath(locale, '/')}>{c}</Link>} />
          </p>
          {!version.intact ? (
            <p className="warning" role="alert">
              {t.integrityWarning}
            </p>
          ) : null}
        </header>
        <div className="intro" lang={textLocale}>
          <Blocks blocks={text.manifesto.intro} />
        </div>
      </div>
      <ManifestoText manifesto={text.manifesto} locale={locale} s={s} textLocale={text.locale} />

      <section id="signature" aria-label={t.signature}>
        {version.kind !== 'draft' && open ? (
          <SignatureBox
            version={{ id: version.id, digest: text.digest, trial: version.kind === 'trial' }}
            initialCount={signatureCount(version.id)}
            openInLocale={signableInLocale(text)}
            share={{ publicSiteUrl: publicSiteUrl(), title: text.manifesto.title, text: text.manifesto.title }}
          />
        ) : (
          <div className="shell">
            <p className="form-note">
              {version.kind !== 'draft' ? (
                <>
                  <RichText text={t.closed} a={(c) => <Link href={routePath(locale, '/participate')}>{c}</Link>} />
                  {currentOpen ? (
                    <>
                      {' '}
                      <RichText text={b(t.openVersion, { version: displayVersion(currentOpen.id) })} a={(c) => <Link href={routePath(locale, `/versions/${currentOpen.id}`)}>{c}</Link>} />
                    </>
                  ) : null}
                </>
              ) : (
                <RichText text={t.draftsNotSignable} a={(c) => <Link href={`${routePath(locale, '/participate')}#propose`}>{c}</Link>} />
              )}
            </p>
          </div>
        )}
      </section>
    </>
  );
}
