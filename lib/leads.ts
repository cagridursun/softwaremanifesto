import fs from 'node:fs';
import path from 'node:path';
import { contentDir } from './settings';
import { DEFAULT_LOCALE, type Locale } from './i18n/locales';

/**
 * One-sentence summaries of the principles (content/leads/<locale>.json, keyed by principle id).
 * They help scanning and sharing; they are not part of the text that is signed, and the page says so.
 */
export function readLeads(locale: Locale): Record<string, string> {
  for (const l of [locale, DEFAULT_LOCALE]) {
    try {
      return JSON.parse(fs.readFileSync(path.join(contentDir(), 'leads', `${l}.json`), 'utf8')) as Record<string, string>;
    } catch {
      /* fall through to the source locale; without a file no summaries are shown */
    }
  }
  return {};
}
