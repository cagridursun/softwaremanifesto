import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LOCALE, LOCALES, LOCALE_NAMES, type Locale, isLocale } from './i18n/locales';
import {
  type Translations,
  type Change,
  ContentError,
  type VersionRecord,
  archivedVersions,
  syncTranslations,
  currentDraft,
  computeContentHash,
  parseManifesto,
  readMeta,
  normalizeText,
  draftText,
  paths,
} from './content';
import { editorSuggestions } from './participation';
import { today, isValidId } from './text';

/** Used by the editor's local CLI only: sealing the draft, opening a version for signature and closing it. */

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function appendChange(record: Change): void {
  let list: Change[] = [];
  try {
    list = JSON.parse(fs.readFileSync(paths.changelog(), 'utf8')) as Change[];
  } catch {
    list = [];
  }
  list.push(record);
  writeJson(paths.changelog(), list);
}

/**
 * Looks for patterns that carry a re-identification risk in a public change note.
 * The automated check is only an aid; the final review is the editor's.
 */
export function lintSummary(digest: string): string[] {
  const problems: string[] = [];
  const text = digest.trim();
  if ([...text].length < 10) problems.push('The note is too short (at least 10 characters).');
  if ([...text].length > 400) problems.push('The note is too long (at most 400 characters).');
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) problems.push('It contains an email address.');
  if (/(^|\s)@\w{2,}/.test(text)) problems.push('It contains a user handle (@...).');
  if (/https?:\/\/|www\./i.test(text)) problems.push('It contains a link.');
  if (/\d[\d\s().-]{6,}\d/.test(text)) problems.push('It contains a number sequence that looks like a phone or ID number.');
  if (/["“”«»]/.test(text)) problems.push('It contains quotation marks; raw suggestion text must not be quoted.');
  try {
    for (const suggestion of editorSuggestions()) {
      if (text.includes(suggestion.id) || text.includes(suggestion.id.slice(0, 8))) problems.push('It contains a submission id.');
      const raw = suggestion.text.trim();
      if (raw.length >= 40 && text.includes(raw.slice(0, 40))) problems.push('It contains a fragment of raw suggestion text.');
    }
  } catch {
    /* without a database only the pattern check runs */
  }
  return [...new Set(problems)];
}

function resolvePrincipleId(principle: string | null): string | null {
  if (!principle) return null;
  const meta = readMeta();
  const mapping = [...meta.principles, ...archivedVersions().flatMap((s) => s.principles)].find((e) => e.id === principle || e.slug === principle);
  if (!mapping) throw new ContentError(`Principle not found: ${principle}`);
  return mapping.id;
}

/** Parses a locale list such as "en,de" or "all". */
export function parseLocaleList(input: string | null): Locale[] {
  if (!input) return [];
  if (input === 'all') return LOCALES.filter((d) => d !== DEFAULT_LOCALE);
  const locales = input.split(',').map((d) => d.trim().toLowerCase());
  const invalid = locales.filter((d) => !isLocale(d) || d === DEFAULT_LOCALE);
  if (invalid.length) throw new ContentError(`Invalid translation locale: ${invalid.join(', ')}. Options: ${LOCALES.filter((d) => d !== DEFAULT_LOCALE).join(', ')} or all`);
  return locales as Locale[];
}

/**
 * Marks translation files as current for the given Turkish content hash: validates each file
 * against the meta mapping and computes its content hash. The editor thereby declares that the
 * translation corresponds to that text.
 */
function markTranslations(existing: Translations | undefined, locales: Locale[], sourceHash: string): Translations {
  const meta = readMeta();
  const result: Translations = { ...(existing ?? {}) };
  for (const locale of locales) {
    const file = path.join(paths.manifestoDir(), `${locale}.md`);
    if (!fs.existsSync(file)) throw new ContentError(`${LOCALE_NAMES[locale]} translation file is missing: content/manifesto/${locale}.md`);
    const md = normalizeText(fs.readFileSync(file, 'utf8'));
    try {
      parseManifesto(md, meta.principles, meta.sections);
    } catch (error) {
      throw new ContentError(`${LOCALE_NAMES[locale]} translation does not match the structure of the Turkish text: ${error instanceof Error ? error.message : ''}`);
    }
    result[locale] = { sourceHash, contentHash: computeContentHash(md) };
  }
  return result;
}

function archiveExists(id: string): boolean {
  return fs.existsSync(path.join(paths.archive(), id, 'version.json'));
}

function writeVersion(record: VersionRecord, md: string): void {
  const dir = path.join(paths.archive(), record.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tr.md'), md, 'utf8');
  writeJson(path.join(dir, 'version.json'), record);
}

/**
 * Gives the draft a new version id: validates the text, writes the content hash to the meta file,
 * creates the immutable archive copy and appends the editor's note to the change history.
 */
export function sealDraft(newId: string, digest: string, principle: string | null, currentTranslations: Locale[] = []): { id: string; contentHash: string; staleTranslations: Locale[] } {
  if (!isValidId(newId)) throw new ContentError('Invalid version id. Example: 0.2-draft');
  const meta = readMeta();
  const md = normalizeText(fs.readFileSync(paths.manifesto(), 'utf8'));
  parseManifesto(md, meta.principles, meta.sections); // validates the number of principles and the slug mapping
  if (archiveExists(newId)) throw new ContentError(`"${newId}" already exists in the archive. Choose a new id.`);
  const principleId = resolvePrincipleId(principle);
  const contentHash = computeContentHash(md);
  const date = today();
  // Translations the editor declares updated are bound to the new Turkish text; the others stay "stale".
  const translations = markTranslations(meta.translations, currentTranslations, contentHash);
  writeJson(paths.meta(), { ...meta, id: newId, updated: date, contentHash, translations });
  writeVersion({ id: newId, kind: 'draft', contentHash, date, openedAt: null, closedAt: null, principles: meta.principles, sections: meta.sections }, md);
  syncTranslations(path.join(paths.archive(), newId), false);
  appendChange({ date, version: newId, principle: principleId, digest: digest.trim() });
  const staleTranslations = (Object.keys(translations) as Locale[]).filter((d) => translations[d]?.sourceHash !== contentHash);
  return { id: newId, contentHash, staleTranslations };
}

/** Adds another change note to the same version (when several principles changed in one version). */
export function addChangeNote(digest: string, principle: string | null): void {
  const meta = readMeta();
  appendChange({ date: today(), version: meta.id, principle: resolvePrincipleId(principle), digest: digest.trim() });
}

/** Opens the immutable copy of the current (sealed) text for signature. The previously open version is closed; signatures are not carried over. */
export function openVersionForSignature(id: string, digest: string): { id: string; contentHash: string; locales: Locale[] } {
  if (!isValidId(id)) throw new ContentError('Invalid version id. Example: 1.0');
  if (archiveExists(id)) throw new ContentError(`"${id}" already exists in the archive. Every text opened for signature gets a new id.`);
  const draft = currentDraft();
  if (!draft.consistent) throw new ContentError('The text has changed since it was last sealed. Give it a new id with "draft seal" first.');
  const now = new Date().toISOString();
  for (const stale of archivedVersions()) {
    if (stale.kind === 'open-for-signature' && !stale.closedAt) closeVersion(stale.id, now);
  }
  writeVersion(
    {
      id,
      kind: 'open-for-signature',
      contentHash: draft.digest,
      date: now.slice(0, 10),
      openedAt: now,
      closedAt: null,
      draftId: draft.meta.id,
      principles: draft.meta.principles,
      sections: draft.meta.sections,
    },
    draft.md,
  );
  // Only current translations are copied; the texts of a version opened for signature never change afterwards.
  const { added } = syncTranslations(path.join(paths.archive(), id), true);
  appendChange({ date: now.slice(0, 10), version: id, principle: null, digest: digest.trim() });
  return { id, contentHash: draft.digest, locales: added };
}

export function closeVersion(id: string, time = new Date().toISOString()): void {
  const file = path.join(paths.archive(), id, 'version.json');
  if (!isValidId(id) || !fs.existsSync(file)) throw new ContentError(`Version not found: ${id}`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8')) as VersionRecord;
  if (record.kind !== 'open-for-signature') throw new ContentError('Only versions opened for signature can be closed.');
  if (record.closedAt) return;
  writeJson(file, { ...record, closedAt: time });
}

/**
 * Approves translations against the current Turkish text: writes the source and content hashes to
 * the meta file and adds the translation to the archive copy of the current draft. If the copy
 * already holds a different sealed translation of the same Turkish text it is left untouched; the
 * correction is published with a new version id.
 */
export function approveTranslations(locales: Locale[]): { approved: Locale[]; added: Locale[]; conflicting: Locale[] } {
  if (!locales.length) throw new ContentError('Name the locale to approve: en, es, fr, nl, de or all.');
  const draft = currentDraft();
  if (!draft.consistent) throw new ContentError('The Turkish text has changed since it was last sealed. Give it a new id with "draft seal" first.');
  const translations = markTranslations(draft.meta.translations, locales, draft.digest);
  writeJson(paths.meta(), { ...draft.meta, translations });
  const archive = path.join(paths.archive(), draft.meta.id);
  const sync = fs.existsSync(path.join(archive, 'version.json')) ? syncTranslations(archive, true) : { added: [], conflicting: [] };
  return { approved: locales, ...sync };
}

/** Translation state of every locale, for the editor's "status" output. */
export function translationStates(): Record<string, string> {
  const draft = currentDraft();
  const result: Record<string, string> = {};
  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;
    result[locale] = draftText(draft, locale).status;
  }
  return result;
}
