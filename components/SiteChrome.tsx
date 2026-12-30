import Link from 'next/link';
import { siteMode } from '@/lib/settings';
import { type Locale, type Dictionary, enabledLocales, routePath } from '@/lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Mark } from './Mark';
import { NavLink } from './NavLink';
import { RepositoryLink } from './RepositoryLink';

type HeaderProps = {
  locale: Locale;
  s: Dictionary;
  /** Hidden from the main navigation while nothing can be submitted; the footer always links to it. */
  participationOpen: boolean;
};

export function SiteHeader({ locale, s, participationOpen }: HeaderProps) {
  const links = [
    { address: '/', name: s.site.manifesto },
    { address: '/news', name: s.site.news },
    ...(participationOpen ? [{ address: '/participate', name: s.site.participation }] : []),
  ];
  return (
    <>
      <a className="skip-link" href="#content">
        {s.site.skip}
      </a>
      {siteMode() === 'preview' ? <p className="preview-banner">{s.site.previewBanner}</p> : null}
      <header className="site-header shell">
        <Link href={routePath(locale, '/')} className="site-name">
          {s.site.name}
        </Link>
        <LanguageSwitcher locale={locale} locales={enabledLocales()} label={s.site.locale} />
        <nav className="site-nav" aria-label={s.site.navLabel}>
          <ul>
            {links.map((link) => (
              <li key={link.address}>
                <NavLink locale={locale} address={link.address}>{link.name}</NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
    </>
  );
}

export function SiteFooter({ locale, s }: { locale: Locale; s: Dictionary }) {
  const groups = [
    [
      ['/', s.site.manifesto],
      ['/versions', s.site.versions],
      ['/sources', s.site.sources],
      ['/news', s.site.news],
    ],
    [
      ['/participate', s.site.myRecords],
      ['/privacy', s.site.privacy],
      ['/terms', s.site.terms],
      ['/contact', s.site.contact],
    ],
  ];
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-row" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <Mark key={i} no={i + 1} />
          ))}
        </div>
        <div className="footer-grid">
          <div className="footer-about">
            <p className="footer-name">{s.site.name}</p>
            <p>{s.site.footerAbout}</p>
            <RepositoryLink s={s} />
          </div>
          <nav aria-label={s.site.footerLabel} className="footer-links">
            {groups.map((group, i) => (
              <ul key={i}>
                {group.map(([address, name]) => (
                  <li key={address}>
                    <Link href={routePath(locale, address)}>{name}</Link>
                  </li>
                ))}
              </ul>
            ))}
          </nav>
        </div>
        <LanguageSwitcher locale={locale} locales={enabledLocales()} label={s.site.locale} className="languages-footer" />
        <p className="footer-note">{s.site.footerCookie}</p>
      </div>
    </footer>
  );
}
