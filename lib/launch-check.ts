import fs from 'node:fs';
import path from 'node:path';
import { currentDraft, versionOpenForSignature, versionText, draftText } from './content';
import { dataProcessingState, controllerContact, missingTranslations } from './data-processing';
import { db } from './db';
import { gitHubCredentials } from './github';
import { DEFAULT_LOCALE, enabledLocales } from './i18n/locales';
import { dataDir, publicSiteUrl, repositoryUrl, searchIndexingEnabled, securityContact, siteMode } from './settings';

export type LaunchCheck = { name: string; state: 'pass' | 'fail' | 'note'; detail: string };

const MIN_FREE_BYTES = 500 * 1024 * 1024;

/** Every precondition of going live. A "fail" blocks the launch, a "note" is for the owner to weigh. Used by the editor CLI only. */
export function launchChecks(): LaunchCheck[] {
  const result: LaunchCheck[] = [];
  const check = (name: string, passed: boolean, good: string, bad: string) => result.push({ name, state: passed ? 'pass' : 'fail', detail: passed ? good : bad });
  const attempt = (name: string, body: () => void) => {
    try {
      body();
    } catch (error) {
      result.push({ name, state: 'fail', detail: error instanceof Error ? error.message : 'unexpected error' });
    }
  };
  const locales = enabledLocales();
  const translated = locales.filter((l) => l !== DEFAULT_LOCALE);

  const url = publicSiteUrl();
  check('Public address', url !== null, url ?? '', 'PUBLIC_SITE_URL must be the real https:// address');
  const live = siteMode() === 'live';
  check('Live mode', live, 'SITE_MODE=live', 'SITE_MODE is not "live"');
  check('Reverse proxy', process.env.TRUSTED_PROXY === 'on', 'TRUSTED_PROXY=on', 'TRUSTED_PROXY is not "on": all visitors would share one rate limit');
  const indexing = (process.env.SEARCH_INDEXING ?? '').trim();
  check(
    'Search indexing',
    searchIndexingEnabled() || indexing === 'off',
    indexing === 'off' ? 'off by choice: search engines will not list the site' : 'on',
    indexing === 'on' ? 'on, but without a valid PUBLIC_SITE_URL it has no effect' : 'decide explicitly: SEARCH_INDEXING=on or off',
  );

  const processing = dataProcessingState();
  check('Data processing details', live && processing.collectionOpen, 'complete and approved', !live ? 'can only be judged with SITE_MODE=live' : `incomplete: ${processing.missing.join('; ')}`);
  if (live && processing.config) {
    const { config } = processing;
    for (const locale of translated) {
      const missing = missingTranslations(config, locale);
      check(`Notice and consent texts (${locale})`, !missing.length, 'complete', `config/data-processing.${locale}.json lacks: ${missing.join(', ')}`);
    }
    if (config.purposes.suggestion.enabled && config.purposes.suggestion.publishToGitHub) {
      check('Suggestions on GitHub', repositoryUrl() !== null && gitHubCredentials() !== null, 'published as issues', 'PUBLIC_REPOSITORY_URL or config/github-app.json is missing: suggestions would wait and never be published');
    }
    const on = Object.entries(config.purposes).filter(([, p]) => p.enabled).map(([name]) => name);
    result.push({ name: 'Open purposes', state: 'note', detail: `${on.join(', ') || 'none'}${config.purposes.comment.enabled ? '' : ' (public comments are switched off)'}` });
  }
  check('Contact page', live && controllerContact() !== null, 'controller name, address and contact channel are set', 'controller name, address or contact channel is missing or synthetic');

  attempt('Manifesto text', () => {
    const draft = currentDraft();
    check('Manifesto text', draft.consistent, `${draft.meta.id} matches its content hash`, 'the text changed after it was sealed; run "draft seal"');
    const stale = translated.map((l) => [l, draftText(draft, l).status] as const).filter(([, status]) => status !== 'current');
    check('Translations of the text', !stale.length, `current in ${locales.join(', ')}`, stale.map(([l, status]) => `${l}: ${status}`).join(', '));

    const open = live ? versionOpenForSignature() : null;
    check('Version open for signature', open !== null && open.contentHash === draft.digest, `version ${open?.id}`, open ? `version ${open.id} is open, but its text differs from the current one` : live ? 'none; run "version open"' : 'can only be judged with SITE_MODE=live');
    if (open) {
      const closed = translated.filter((l) => versionText(open, l).status !== 'current');
      check('Translations of the open version', !closed.length, 'signable in every published locale', `not signable in: ${closed.join(', ')}`);
    }
  });

  attempt('Data directory', () => {
    fs.mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
    const probe = path.join(dataDir(), `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
    const disk = fs.statfsSync(dataDir());
    const free = disk.bavail * disk.bsize;
    check('Data directory', free >= MIN_FREE_BYTES, `writable, ${(free / 1024 ** 3).toFixed(1)} GB free`, `only ${Math.round(free / 1024 ** 2)} MB free`);
  });
  if (live) {
    attempt('No trial data in the live database', () => {
      // Demo comments and everything recorded under the preview notice carry a "preview" notice version.
      const count = ['signatures', 'reactions', 'suggestions', 'comments', 'consents']
        .map((table) => (db().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE notice_version LIKE 'preview%'`).get() as { n: number }).n)
        .reduce((a, b) => a + b, 0);
      check('No trial data in the live database', count === 0, 'none found', `${count} record(s) come from the preview`);
    });
  } else {
    check('No trial data in the live database', false, '', 'can only be judged with SITE_MODE=live');
  }
  result.push({ name: 'Security contact', state: securityContact() ? 'pass' : 'note', detail: securityContact() ?? 'SECURITY_CONTACT is empty, so there is no security.txt (optional)' });
  return result;
}
