import path from 'node:path';
import { publicSiteUrl } from './site-address';

export { type SiteMode, publicSiteUrl, siteMode } from './site-address';

export function contentDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.CONTENT_DIR || path.join(process.cwd(), 'content'));
}

export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || path.join(process.cwd(), 'data'));
}

export function configDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.CONFIG_DIR || path.join(process.cwd(), 'config'));
}

export function publicSiteHost(): string | null {
  const address = publicSiteUrl();
  return address ? new URL(address).host : null;
}

/** The draft preview is closed to search engines by default. */
export function searchIndexingEnabled(): boolean {
  return process.env.SEARCH_INDEXING === 'on' && publicSiteUrl() !== null;
}

/** Contact for security reports ("mailto:..." or an https address), published in /.well-known/security.txt. Optional. */
export function securityContact(): string | null {
  const value = (process.env.SECURITY_CONTACT || '').trim();
  return /^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|https:\/\/\S+)$/.test(value) ? value : null;
}

/** Public GitHub repository ("https://github.com/<owner>/<name>"). Its discussions are the public contact channel. Optional. */
export function repositoryUrl(): string | null {
  const value = (process.env.PUBLIC_REPOSITORY_URL || '').trim().replace(/\/$/, '');
  return /^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(value) ? value : null;
}

export const SITE_NAME = 'Software Labour Manifesto';
