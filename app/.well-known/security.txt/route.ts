import { LOCALES } from '@/lib/i18n/locales';
import { publicSiteUrl, securityContact } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/** RFC 9116. Published only when a contact is configured; the expiry date moves along while the site runs. */
export function GET(): Response {
  const contact = securityContact();
  if (!contact) return new Response('Not found', { status: 404 });
  const origin = publicSiteUrl();
  const lines = [
    `Contact: ${contact}`,
    `Expires: ${new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString()}`,
    `Preferred-Languages: ${LOCALES.join(', ')}`,
    ...(origin ? [`Canonical: ${origin}/.well-known/security.txt`] : []),
  ];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
