import type { Metadata } from 'next';
import Link from 'next/link';
import { RichText } from '@/components/RichText';
import { siteMode } from '@/lib/settings';
import { resolveLocale, statusName, pageMetadata, siteDictionary } from '@/lib/view';
import { b, plural, displayVersion, formatDate, routePath } from '@/lib/i18n';
import { changelog, currentDraft, isOpenForSignature, versionStatus, versionText, draftText, allVersions } from '@/lib/content';
import { purposeOpen } from '@/lib/data-processing';
import { signatureCount } from '@/lib/participation';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  return pageMetadata(locale, '/versions', s.versions.title, s.versions.description);
}

export default async function VersionsPage({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  const t = s.versions;
  const draft = currentDraft();
  const all = allVersions();
  // A draft that was opened for signature unchanged is listed once, as the version that can be signed.
  const versions = all.filter((v) => v.kind !== 'draft' || !all.some((x) => x.kind === 'open-for-signature' && x.contentHash === v.contentHash));
  const signingOpen = purposeOpen('signature', locale);
  const history = changelog(locale);
  const preview = siteMode() === 'preview';
  // Principle names are looked up in the current draft and in archived versions, so a removed principle still has a name.
  const principleName = (id: string): string => {
    for (const m of [draftText(draft, locale).manifesto, ...versions.map((x) => versionText(x, locale).manifesto)]) {
      const principle = m.principles.find((i) => i.id === id);
      if (principle) return `${principle.no}. ${principle.title}`;
    }
    return t.removed;
  };

  return (
    <div className="shell page">
      <header className="page-head">
        <h1>{t.title}</h1>
        <p className="lead">{t.intro}</p>
      </header>

      <section aria-labelledby="archive-title">
        <h2 id="archive-title">{t.archive}</h2>
        <ul className="ruled-list">
          {versions.map((version) => {
            const open = isOpenForSignature(version) && signingOpen;
            return (
              <li key={version.id}>
                <article className="entry">
                  <div className="entry-meta">
                    <p>
                      <strong>{version.kind === 'open-for-signature' && !signingOpen ? t.statusClosed : statusName(s, versionStatus(version, draft.meta.id))}</strong>
                    </p>
                    <p>{version.openedAt ? b(t.opened, { date: formatDate(version.openedAt, locale) }) : b(t.date, { date: formatDate(version.date, locale) })}</p>
                    {version.closedAt ? <p>{b(t.closedOn, { date: formatDate(version.closedAt, locale) })}</p> : null}
                  </div>
                  <div className="entry-main">
                    <h3>
                      <Link href={routePath(locale, `/versions/${version.id}`)}>{b(t.version, { version: displayVersion(version.id) })}</Link>
                    </h3>
                    {version.kind !== 'draft' ? (
                      <p>
                        <RichText text={plural(locale, signatureCount(version.id), t.activeSignatures)} />
                        {open ? '' : ` ${t.signingClosed}`}
                        {version.kind === 'trial' ? ` · ${t.trialRecords}` : ''}
                      </p>
                    ) : null}
                    {!version.intact ? <p className="warning">{t.integrity}</p> : null}
                    <p>
                      <Link href={routePath(locale, `/versions/${version.id}`)} aria-label={`${open ? t.readAndSign : t.readTheText}: ${b(t.version, { version: displayVersion(version.id) })}`}>
                        {open ? t.readAndSign : t.readTheText}
                      </Link>
                    </p>
                    <details>
                      <summary>{t.contentHash}</summary>
                      <p>
                        <code>{version.contentHash.replace('sha256:', '')}</code>
                      </p>
                    </details>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
        {versions.length === 0 ? <p>{t.archiveEmpty}</p> : null}
        {preview ? <p className="small">{t.previewNote}</p> : null}
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title">{t.history}</h2>
        <p>{t.historyNote}</p>
        {history.length === 0 ? (
          <p>{t.historyEmpty}</p>
        ) : (
          <div className="table-wrap" role="region" aria-label={t.tableLabel} tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t.colDate}</th>
                  <th scope="col">{t.colVersion}</th>
                  <th scope="col">{t.colPrinciple}</th>
                  <th scope="col">{t.colChange}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((d, i) => (
                  <tr key={`${d.version}-${i}`}>
                    <td>
                      <time dateTime={d.date}>{formatDate(d.date, locale)}</time>
                    </td>
                    <td>{all.some((x) => x.id === d.version) ? <Link href={routePath(locale, `/versions/${d.version}`)}>{displayVersion(d.version)}</Link> : displayVersion(d.version)}</td>
                    <td>{d.principle ? principleName(d.principle) : t.wholeText}</td>
                    {/* A change note without a translation stays in Turkish and is marked with its language. */}
                    <td lang={d.digestLocale && d.digestLocale !== locale ? d.digestLocale : undefined}>{d.digest}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
