import type { Metadata } from 'next';
import Link from 'next/link';
import { RichText } from '@/components/RichText';
import { resolveLocale, pageMetadata, siteDictionary } from '@/lib/view';
import { b, formatDate, routePath } from '@/lib/i18n';
import { totals } from '@/lib/participation';
import { PURPOSES, dataProcessingState, localizedDataProcessing } from '@/lib/data-processing';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  return pageMetadata(locale, '/privacy', s.privacy.title, s.privacy.description);
}

export default async function PrivacyPage({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  const t = s.privacy;
  const status = dataProcessingState();
  const local = status.notice ? localizedDataProcessing(status.notice, locale) : null;
  const config = local?.config ?? null;
  // Every purpose that is open, and every closed one that still has records.
  const stored = config ? totals() : {};
  const listed = config ? PURPOSES.filter((p) => config.purposes[p].enabled || (stored[p] > 0 && config.purposes[p].description)) : [];
  // If the controller's texts are not translated into this locale they are shown in Turkish and marked as such.
  const lang = local && local.textLocale !== locale ? local.textLocale : undefined;
  const participation = (c: string) => <Link href={routePath(locale, '/participate')}>{c}</Link>;
  const basis: Record<string, string> = { 'explicit-consent': t.basisConsent, 'legitimate-interest': t.basisLegitimateInterest, other: t.basisOther };

  return (
    <div className="shell page legal">
      <header className="page-head">
        <h1>{t.title}</h1>
      </header>

      {status.mode === 'preview' ? (
        <p className="form-note" role="note">
          <RichText text={t.preview} />
        </p>
      ) : null}

      {!status.collectionOpen ? (
        <p className="form-note" role="note">
          <RichText text={t.closed} />
        </p>
      ) : null}
      {!config ? (
        <>
          <h2>{t.whatItDoes}</h2>
          <ul>
            <li>{t.does1}</li>
            <li>{t.does2}</li>
            <li>
              <RichText text={t.does3} a={participation} />
            </li>
          </ul>
        </>
      ) : (
        <>
          <p className="small">
            <RichText text={b(t.versionLine, { version: config.noticeVersion, date: formatDate(config.noticeDate, locale) })} />
          </p>
          <p className="lead">{t.spot}</p>
          {lang ? <p className="translation-note translation-warning">{s.translation.turkishOnly}</p> : null}

          <section aria-labelledby="controller">
            <h2 id="controller">{t.b1}</h2>
            <dl className="facts" lang={lang}>
              <div>
                <dt lang={locale}>{t.dataController}</dt>
                <dd>{config.dataController.name}</dd>
              </div>
              <div>
                <dt lang={locale}>{t.address}</dt>
                <dd>{config.dataController.address}</dd>
              </div>
              <div>
                <dt lang={locale}>{t.representative}</dt>
                <dd>{config.dataController.representative}</dd>
              </div>
              <div>
                <dt lang={locale}>{t.contactChannel}</dt>
                <dd>{config.dataController.contactChannel}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="data">
            <h2 id="data">{t.b2}</h2>
            <p lang={lang}>{config.collectionMethod}</p>
            <p>{t.idNote}</p>
            <p>
              <RichText text={t.notCollected} />
            </p>
          </section>

          <section aria-labelledby="purposes">
            <h2 id="purposes">{t.b3}</h2>
            {listed.map((purpose) => {
              const a = config.purposes[purpose];
              return (
                <div key={purpose} className="purpose">
                  <h3 lang={lang}>{a.name}</h3>
                  <dl className="facts" lang={lang}>
                    <div>
                      <dt lang={locale}>{t.purpose}</dt>
                      <dd>{a.description}</dd>
                    </div>
                    <div>
                      <dt lang={locale}>{t.dataCategories}</dt>
                      <dd>{a.dataCategories.join('; ')}</dd>
                    </div>
                    <div>
                      <dt lang={locale}>{t.legalBasis}</dt>
                      <dd>
                        <span lang={locale}>{basis[a.legalBasis] ?? a.legalBasis}.</span> {a.basisDescription}
                      </dd>
                    </div>
                    <div>
                      <dt lang={locale}>{t.specialCategory}</dt>
                      <dd>{a.specialCategoryAssessment}</dd>
                    </div>
                    <div>
                      <dt lang={locale}>{t.retentionPeriod}</dt>
                      <dd lang={locale}>{b(t.retentionText, { days: a.retentionDays })}</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
            <p>{t.consentExplanation}</p>
          </section>

          <section aria-labelledby="recipients">
            <h2 id="recipients">{t.b4}</h2>
            <dl className="facts" lang={lang}>
              <div>
                <dt lang={locale}>{t.recipientGroups}</dt>
                <dd>{config.recipients.join('; ')}</dd>
              </div>
              <div>
                <dt lang={locale}>{t.hosting}</dt>
                <dd>
                  {config.hosting.provider} · {config.hosting.countries.join('; ')}
                </dd>
              </div>
              <div>
                <dt lang={locale}>{t.access}</dt>
                <dd>{config.hosting.accessCountries.join('; ')}</dd>
              </div>
              <div>
                <dt lang={locale}>{t.transfer}</dt>
                <dd>{config.hosting.crossBorderTransfer}</dd>
              </div>
            </dl>
            <p>{t.rawText}</p>
          </section>

          <section aria-labelledby="retention">
            <h2 id="retention">{t.b5}</h2>
            <ul>
              <li>{t.s1}</li>
              <li>{b(t.s2, { days: config.session.idleDays })}</li>
              <li>{b(t.s3, { description: config.securityLog.description, days: config.securityLog.retentionDays })}</li>
              {listed.includes('comment') ? <li>{t.reportNote}</li> : null}
              <li>{b(t.s4, { description: config.backup.description, days: config.backup.retentionDays })}</li>
            </ul>
          </section>

          <section aria-labelledby="cookies">
            <h2 id="cookies">{t.b6}</h2>
            <p>{t.cookie}</p>
          </section>

          <section id="rights" aria-labelledby="rights-title">
            <h2 id="rights-title">{t.b7}</h2>
            <p>{t.rightsIntro}</p>
            <ul>
              <li>
                <RichText text={t.h1} a={participation} />
              </li>
              <li>
                <RichText text={t.h2} />
              </li>
              <li>
                <RichText text={t.h3} />
              </li>
              <li>
                <RichText text={b(t.h4, { channel: config.dataController.contactChannel })} />
              </li>
            </ul>
            <p>{t.rightsTail}</p>
          </section>

          <section aria-labelledby="complaints">
            <h2 id="complaints">{t.b8}</h2>
            <p>
              <RichText text={t.complaint} />
            </p>
          </section>
        </>
      )}

      <section aria-labelledby="reference-sources">
        <h2 id="reference-sources">{t.sources}</h2>
        <ul>
          <li>
            <a href="https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf" rel="noopener noreferrer" hrefLang="tr">
              {t.k1}
            </a>
          </li>
          <li>
            <a href="https://kvkk.gov.tr/SharedFolderServer/CMSFiles/a569a068-c079-4189-b134-f57bc727af7d.pdf" rel="noopener noreferrer" hrefLang="tr">
              {t.k2}
            </a>
          </li>
          <li>
            <a href="https://www.kvkk.gov.tr/Icerik/8143/Kisisel-Verilerin-Yurt-Disina-Aktarilmasi-Rehberi" rel="noopener noreferrer" hrefLang="tr">
              {t.k3}
            </a>
          </li>
          <li>
            <a href="https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32016R0679" rel="noopener noreferrer">
              {t.k4}
            </a>
          </li>
          <li>
            <a href="https://www.edpb.europa.eu/documents/guideline/guidelines-052020-on-consent-under-regulation-2016679_en" rel="noopener noreferrer">
              {t.k5}
            </a>
          </li>
        </ul>
      </section>
    </div>
  );
}
