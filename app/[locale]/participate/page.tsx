import type { Metadata } from 'next';
import Link from 'next/link';
import { ParticipationManager } from '@/components/ParticipationManager';
import { SuggestionForm } from '@/components/SuggestionForm';
import { RichText } from '@/components/RichText';
import { repositoryUrl } from '@/lib/settings';
import { resolveLocale, pageMetadata, pageState, siteDictionary } from '@/lib/view';
import { routePath } from '@/lib/i18n';
import { publicVersions } from '@/lib/content';
import { PURPOSES, dataProcessingState, localizedDataProcessing, purposeOpen } from '@/lib/data-processing';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ principle?: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const s = siteDictionary(locale);
  return {
    ...pageMetadata(locale, '/participate', s.participation.title, s.participation.description),
    // Record management is closed to indexing and its responses are never cached (see next.config.ts).
    robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  };
}

export default async function ParticipatePage({ params, searchParams }: Props) {
  const locale = resolveLocale((await params).locale);
  const { draft, text, open, closedVersion, thisTextOpen, s } = pageState(locale);
  const t = s.participation;
  const { config } = dataProcessingState();
  const local = config ? localizedDataProcessing(config, locale).config : null;
  const anyOpen = PURPOSES.some((purpose) => purposeOpen(purpose, locale));
  const signHref = open && !thisTextOpen ? routePath(locale, `/versions/${open.id}`) : `${routePath(locale, '/')}#signature`;
  const principles = text.manifesto.principles;
  const principleNames = Object.fromEntries(principles.map((i) => [i.id, { no: i.no, title: i.title, slug: i.slug }]));

  const requested = (await searchParams).principle;
  const initialPrinciple = principles.find((p) => p.id === requested)?.id;

  return (
    <div className="shell page">
      <header className="page-head">
        <h1>{t.title}</h1>
        <p className="lead">{t.intro}</p>
        {!anyOpen ? (
          <p className="form-note" role="note">
            <RichText text={t.closed} />
          </p>
        ) : null}
        <p>{open && purposeOpen('signature', locale) ? <RichText text={t.openVersion} a={(c) => <Link href={signHref}>{c}</Link>} /> : open || closedVersion ? s.signature.closed : t.noneOpen}</p>
      </header>

      <section id="my-records" className="split" aria-labelledby="my-records-title">
        <h2 id="my-records-title">{t.myRecords}</h2>
        <ParticipationManager principleNames={principleNames} knownVersions={publicVersions().map((x) => x.id)} contactChannel={local?.dataController.contactChannel ?? null} />
      </section>

      {purposeOpen('suggestion', locale) ? (
        <section id="propose" className="split" aria-labelledby="propose-title">
          <div>
            <h2 id="propose-title">{t.proposeTitle}</h2>
            <p>{t.proposeIntro}</p>
          </div>
          <SuggestionForm principles={principles.map((i) => ({ id: i.id, no: i.no, title: i.title }))} versionId={draft.meta.id} repository={repositoryUrl()} initialPrinciple={initialPrinciple} />
        </section>
      ) : null}
    </div>
  );
}
