/**
 * Settings that proxy.ts needs. They are kept apart from lib/settings.ts because the build traces every
 * directory path a module resolves, and would copy the data directory next to the proxy.
 */

export type SiteMode = 'preview' | 'live';

/** preview: synthetic data and the trial version. live: real participation; only a version opened by the editor can be signed. */
export function siteMode(): SiteMode {
  return process.env.SITE_MODE === 'live' ? 'live' : 'preview';
}

const LOCAL_HOSTS = /^(localhost|127\.|0\.0\.0\.0|\[?::1\]?|10\.|192\.168\.|169\.254\.)/;
const LOCAL_SUFFIXES = /\.(local|localhost|test|invalid|internal|lan)$/;

/**
 * Address used for sharing. It is only returned when the site owner has configured a real HTTPS
 * address; local addresses are never handed to external platforms.
 */
export function publicSiteUrl(): string | null {
  const raw = (process.env.PUBLIC_SITE_URL || '').trim();
  if (!raw) return null;
  try {
    const address = new URL(raw);
    if (address.protocol !== 'https:') return null;
    const name = address.hostname.toLowerCase();
    if (LOCAL_HOSTS.test(name) || LOCAL_SUFFIXES.test(name) || !name.includes('.')) return null;
    return address.origin;
  } catch {
    return null;
  }
}

/** HSTS is only sent by a live site with a real HTTPS address. */
export function strictTransportSecurity(): boolean {
  return siteMode() === 'live' && publicSiteUrl() !== null;
}
