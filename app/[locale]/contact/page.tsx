import type { Metadata } from 'next';
import Link from 'next/link';
import { RichText } from '@/components/RichText';
import { controllerContact, purposeOpen } from '@/lib/data-processing';
import { resolveLocale, pageMetadata, siteDictionary } from '@/lib/view';
import { repositoryUrl } from '@/lib/settings';
import { routePath } from '@/lib/i18n';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = siteDictionary(locale).contact;
  return pageMetadata(locale, '/contact', t.title, t.description);
}

export default async function ContactPage({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const t = siteDictionary(locale).contact;
  const repository = repositoryUrl();
  const contact = controllerContact(locale);
  const isEmail = contact ? /^\S+@\S+\.\S+$/.test(contact.contactChannel) : false;
  return (
    <div className="shell page">
      <header className="page-head">
        <h1>{t.title}</h1>
      </header>
      {repository ? (
        <section className="split" aria-labelledby="public-contact">
          <h2 id="public-contact">{t.publicTitle}</h2>
          <p>
            <RichText
              text={t.publicText}
              a={(c) => (
                <a href={`${repository}/discussions`} rel="noopener noreferrer">
                  {c}
                </a>
              )}
            />
          </p>
        </section>
      ) : null}
      <section aria-labelledby="private-contact">
      <h2 id="private-contact">{t.privateTitle}</h2>
      <p>{contact ? t.intro : t.missing}</p>
      {contact ? (
        <>
          {contact.synthetic ? <p className="form-note">{t.synthetic}</p> : null}
          <dl className="facts">
            <div>
              <dt>{t.controller}</dt>
              <dd>{contact.name}</dd>
            </div>
            <div>
              <dt>{t.address}</dt>
              <dd>{contact.address}</dd>
            </div>
            <div>
              <dt>{t.channel}</dt>
              <dd>{isEmail ? <a href={`mailto:${contact.contactChannel}`}>{contact.contactChannel}</a> : contact.contactChannel}</dd>
            </div>
            {contact.hostingProvider ? (
              <div>
                <dt>{t.hosting}</dt>
                <dd>{contact.hostingProvider}</dd>
              </div>
            ) : null}
          </dl>
        </>
      ) : null}
      </section>
      {purposeOpen('suggestion', locale) ? (
        <p>
          <RichText text={t.suggestions} a={(c) => <Link href={`${routePath(locale, '/participate')}#propose`}>{c}</Link>} />
        </p>
      ) : null}
    </div>
  );
}
