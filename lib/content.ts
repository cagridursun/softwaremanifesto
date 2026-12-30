import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cache } from 'react';
import { contentDir, siteMode, dataDir } from './settings';
import { DEFAULT_LOCALE, LOCALES, type Locale } from './i18n/locales';
import { type Block, blockPlainText, parseBlocks, plainText } from './markdown';
import { splitSentences, isValidId } from './text';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type PrincipleMapping = { no: number; id: string; slug: string; aliases?: string[] };
export type SectionMapping = { order: number; id: string; anchor: string };

/** Which Turkish text a translation was made from (sourceHash) and the translation's own content hash. */
export type TranslationInfo = { sourceHash: string; contentHash: string };
export type Translations = Partial<Record<Locale, TranslationInfo>>;

export type DraftMeta = {
  id: string;
  status: 'draft';
  locale: string;
  updated: string;
  contentHash: string;
  principles: PrincipleMapping[];
  sections: SectionMapping[];
  translations?: Translations;
};

export type Principle = {
  no: number;
  id: string;
  slug: string;
  title: string;
  blocks: Block[];
  sentences: string[];
  digest: string;
};

export type Section = { id: string; anchor: string; title: string; blocks: Block[] };
export type SourceLink = { label: string; address: string };

export type Manifesto = {
  title: string;
  intro: Block[];
  introSentences: string[];
  principles: Principle[];
  sections: Section[];
  sourcesTitle: string;
  sources: SourceLink[];
};

export type VersionKind = 'draft' | 'open-for-signature' | 'trial';

export type VersionRecord = {
  id: string;
  kind: VersionKind;
  contentHash: string;
  date: string;
  openedAt: string | null;
  closedAt: string | null;
  draftId?: string;
  principles: PrincipleMapping[];
  sections: SectionMapping[];
  translations?: Translations;
};

export type Version = VersionRecord & {
  /** Does the text on disk still match the recorded content hash? */
  intact: boolean;
  md: string;
  manifesto: Manifesto;
  dir: string;
};

export type Change = { date: string; version: string; principle: string | null; digest: string; digestLocale?: Locale };

/**
 * Text to show in a locale.
 *  original      the Turkish source text itself
 *  current       the translation matches the Turkish text being shown
 *  stale         the translation was made from an earlier state of the Turkish text
 *  inconsistent  the translation file does not match its recorded hash (edited without approval)
 *  missing       no translation; the Turkish text is shown instead
 */
export type TextState = 'original' | 'current' | 'stale' | 'inconsistent' | 'missing';

export type LocalizedText = {
  requested: Locale;
  /** Language of the text actually shown (Turkish when there is no translation). */
  locale: Locale;
  status: TextState;
  md: string;
  digest: string;
  manifesto: Manifesto;
};

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

export function normalizeText(md: string): string {
  return md.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trimEnd() + '\n';
}

/** Content hash (SHA-256) used for immutability checks. Line-ending differences do not change it. */
export function computeContentHash(md: string): string {
  return 'sha256:' + createHash('sha256').update(normalizeText(md), 'utf8').digest('hex');
}

export class ContentError extends Error {}

export function parseManifesto(md: string, principleMapping: PrincipleMapping[], sectionMapping: SectionMapping[]): Manifesto {
  const blocks = parseBlocks(md);
  let title = '';
  const intro: Block[] = [];
  const principles: Principle[] = [];
  const sections: Section[] = [];
  let target: Block[] = intro;
  let sectionIndex = 0;

  for (const block of blocks) {
    if (block.kind === 'heading' && block.level === 1) {
      if (!title) title = block.text;
      continue;
    }
    if (block.kind === 'rule') continue;
    if (block.kind === 'heading' && block.level === 2) {
      const numbered = /^(\d+)\.\s+(.+)$/.exec(block.text);
      if (numbered) {
        const no = Number(numbered[1]);
        const mapping = principleMapping.find((e) => e.no === no);
        if (!mapping) throw new ContentError(`Principle ${no} has no slug mapping in the meta file.`);
        const principle: Principle = { no, id: mapping.id, slug: mapping.slug, title: numbered[2], blocks: [], sentences: [], digest: '' };
        principles.push(principle);
        target = principle.blocks;
      } else {
        sectionIndex += 1;
        const mapping = sectionMapping.find((e) => e.order === sectionIndex);
        if (!mapping) throw new ContentError(`Section "${block.text}" has no mapping in the meta file.`);
        const section: Section = { id: mapping.id, anchor: mapping.anchor, title: block.text, blocks: [] };
        sections.push(section);
        target = section.blocks;
      }
      continue;
    }
    target.push(block);
  }

  if (!title) throw new ContentError('Manifesto title (# ...) not found.');
  if (principles.length !== principleMapping.length) {
    throw new ContentError(`The text has ${principles.length} principles, but the meta file defines ${principleMapping.length} mappings.`);
  }
  const slugs = new Set<string>();
  for (const e of principleMapping) {
    for (const s of [e.slug, ...(e.aliases ?? [])]) {
      if (!isValidId(s)) throw new ContentError(`Invalid principle slug: ${s}`);
      if (slugs.has(s)) throw new ContentError(`Principle slug used twice: ${s}`);
      slugs.add(s);
    }
  }

  for (const principle of principles) {
    const paragraphs = principle.blocks.map(blockPlainText).filter(Boolean);
    principle.sentences = paragraphs.flatMap(splitSentences);
    principle.digest = principle.sentences[0] ?? '';
  }

  const sourcesSection = sections.find((b) => b.id === 'sources');
  const sources: SourceLink[] = [];
  for (const block of sourcesSection?.blocks ?? []) {
    if (block.kind !== 'list') continue;
    for (const item of block.items) {
      for (const part of item) {
        if (part.kind === 'link') sources.push({ label: plainText(part.content), address: part.address });
      }
    }
  }

  return {
    title,
    intro,
    introSentences: intro.map(blockPlainText).flatMap(splitSentences),
    principles,
    sections: sections.filter((b) => b.id !== 'sources'),
    sourcesTitle: sourcesSection?.title ?? 'Kaynaklar',
    sources,
  };
}

/* ------------------------------------------------------------------ */
/* File paths                                                          */
/* ------------------------------------------------------------------ */

export const paths = {
  manifestoDir: () => path.join(contentDir(), 'manifesto'),
  manifesto: () => path.join(contentDir(), 'manifesto', 'tr.md'),
  meta: () => path.join(contentDir(), 'manifesto', 'meta.json'),
  archive: () => path.join(contentDir(), 'versions'),
  changelog: () => path.join(contentDir(), 'versions', 'changelog.json'),
  trial: () => path.join(dataDir(), 'trial-versions'),
  news: () => path.join(contentDir(), 'news.json'),
  sourceNotes: () => path.join(contentDir(), 'sources.json'),
  contentTranslation: (locale: Locale) => path.join(contentDir(), 'locales', `${locale}.json`),
};

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8').replace(/^﻿/, '')) as T;
}

function writeJson(file: string, data: unknown): void {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/* ------------------------------------------------------------------ */
/* Current draft                                                       */
/* ------------------------------------------------------------------ */

export function readMeta(): DraftMeta {
  const meta = readJson<DraftMeta>(paths.meta());
  if (!isValidId(meta.id)) throw new ContentError('meta.json: invalid version id.');
  if (meta.status !== 'draft') throw new ContentError('meta.json: status must be "draft".');
  if (!Array.isArray(meta.principles) || !Array.isArray(meta.sections)) throw new ContentError('meta.json: principle and section mappings are missing.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.updated)) throw new ContentError('meta.json: the updated date must be YYYY-MM-DD.');
  return meta;
}

export type CurrentDraft = {
  meta: DraftMeta;
  md: string;
  digest: string;
  manifesto: Manifesto;
  /** Does the text match the content hash in the meta file? If not, the text changed without a new version id. */
  consistent: boolean;
};

/**
 * Files are read again for every request, so an edit shows at once. `cache` only shares the result within the
 * rendering of one page, whose layout, metadata and body all ask for it; elsewhere it has no effect.
 */
export const currentDraft = cache((): CurrentDraft => {
  const meta = readMeta();
  const md = normalizeText(fs.readFileSync(/*turbopackIgnore: true*/ paths.manifesto(), 'utf8'));
  const digest = computeContentHash(md);
  const manifesto = parseManifesto(md, meta.principles, meta.sections);
  return { meta, md, digest, manifesto, consistent: digest === meta.contentHash };
});

/* ------------------------------------------------------------------ */
/* Translations                                                        */
/* ------------------------------------------------------------------ */

type OriginalText = { md: string; digest: string; manifesto: Manifesto };

function resolveLocalizedText(dir: string, locale: Locale, info: TranslationInfo | undefined, original: OriginalText, principles: PrincipleMapping[], sections: SectionMapping[]): LocalizedText {
  if (locale === DEFAULT_LOCALE) return { requested: locale, locale, status: 'original', ...original };
  const missing: LocalizedText = { requested: locale, locale: DEFAULT_LOCALE, status: 'missing', ...original };
  const file = path.join(dir, `${locale}.md`);
  if (!info || !fs.existsSync(file)) return missing;
  try {
    const md = normalizeText(fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8'));
    const digest = computeContentHash(md);
    const manifesto = parseManifesto(md, principles, sections);
    const status: TextState = digest !== info.contentHash ? 'inconsistent' : info.sourceHash !== original.digest ? 'stale' : 'current';
    return { requested: locale, locale, status, md, digest, manifesto };
  } catch {
    return missing; // the translation file does not match the structure of the Turkish text
  }
}

/** The current (working) text in the requested locale. The Turkish text is always the original. */
export function draftText(draft: CurrentDraft, locale: Locale): LocalizedText {
  return resolveLocalizedText(paths.manifestoDir(), locale, draft.meta.translations?.[locale], draft, draft.meta.principles, draft.meta.sections);
}

/** The immutable copy of an archived version in the requested locale. */
export function versionText(version: Version, locale: Locale): LocalizedText {
  return resolveLocalizedText(version.dir, locale, version.translations?.[locale], { md: version.md, digest: version.contentHash, manifesto: version.manifesto }, version.principles, version.sections);
}

/**
 * Adds translations from the working directory to a version snapshot. A current translation that
 * is already in the snapshot is never changed; only a missing or stale copy is replaced.
 */
export function syncTranslations(dir: string, onlyCurrent: boolean): { added: Locale[]; conflicting: Locale[] } {
  const result = { added: [] as Locale[], conflicting: [] as Locale[] };
  const file = path.join(dir, 'version.json');
  const draft = currentDraft();
  const record = readJson<VersionRecord>(file);
  if (record.contentHash !== draft.digest) return result; // this snapshot belongs to a different Turkish text
  const translations: Translations = { ...(record.translations ?? {}) };
  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;
    const text = draftText(draft, locale);
    const info = draft.meta.translations?.[locale];
    if (!info || text.status === 'missing' || text.status === 'inconsistent') continue;
    if (onlyCurrent && text.status !== 'current') continue;
    const existing = translations[locale];
    if (existing && existing.sourceHash === record.contentHash) {
      if (existing.contentHash !== text.digest) result.conflicting.push(locale);
      continue;
    }
    if (existing && existing.contentHash === text.digest && existing.sourceHash === info.sourceHash) continue;
    fs.writeFileSync(path.join(dir, `${locale}.md`), text.md, 'utf8');
    translations[locale] = { sourceHash: info.sourceHash, contentHash: text.digest };
    result.added.push(locale);
  }
  if (result.added.length) writeJson(file, { ...record, translations });
  return result;
}

/* ------------------------------------------------------------------ */
/* Version archive                                                     */
/* ------------------------------------------------------------------ */

function readVersion(dir: string): Version | null {
  try {
    const record = readJson<VersionRecord>(path.join(dir, 'version.json'));
    const md = normalizeText(fs.readFileSync(/*turbopackIgnore: true*/ path.join(dir, 'tr.md'), 'utf8'));
    return {
      ...record,
      md,
      dir,
      intact: computeContentHash(md) === record.contentHash,
      manifesto: parseManifesto(md, record.principles, record.sections),
    };
  } catch {
    return null;
  }
}

function versionsInDir(root: string): Version[] {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((input) => input.isDirectory() && isValidId(input.name))
    .map((input) => readVersion(path.join(root, input.name)))
    .filter((s): s is Version => s !== null);
}

function toVersionRecord(version: Version): VersionRecord {
  const { md: _md, manifesto: _manifesto, intact: _intact, dir: _dir, ...record } = version;
  return record;
}

export function trialId(draftId: string): string {
  return `${draftId.replace(/-draft$/i, '')}-trial`;
}

const globalStore = globalThis as unknown as { __slmTranslationSignature?: Map<string, string> };

/**
 * In the local preview, prepares the "trial version" copy of the current text. The copy lives in
 * the data directory (outside Git) and is only created while the text matches the hash in the meta
 * file. Translations approved later are added to the copy; existing text is never changed.
 */
export function ensureTrialVersion(): void {
  if (siteMode() !== 'preview') return;
  let draft: CurrentDraft;
  try {
    draft = currentDraft();
  } catch {
    return;
  }
  if (!draft.consistent) return;
  const id = trialId(draft.meta.id);
  const target = path.join(paths.trial(), id);
  if (!fs.existsSync(path.join(target, 'version.json'))) {
    fs.mkdirSync(paths.trial(), { recursive: true });
    try {
      fs.mkdirSync(target);
    } catch {
      return; // another request created it at the same time
    }
    const now = new Date().toISOString();
    // Close earlier trial versions for signature; their text stays readable in the archive.
    for (const stale of versionsInDir(paths.trial())) {
      if (stale.id !== id && !stale.closedAt) writeJson(path.join(stale.dir, 'version.json'), { ...toVersionRecord(stale), closedAt: now });
    }
    const record: VersionRecord = {
      id,
      kind: 'trial',
      contentHash: draft.digest,
      date: now.slice(0, 10),
      openedAt: now,
      closedAt: null,
      draftId: draft.meta.id,
      principles: draft.meta.principles,
      sections: draft.meta.sections,
    };
    fs.writeFileSync(path.join(target, 'tr.md'), draft.md);
    writeJson(path.join(target, 'version.json'), record);
  }
  // If the translation state has not changed, the files are not read again.
  const signature = `${draft.digest}|${JSON.stringify(draft.meta.translations ?? {})}`;
  const memo = (globalStore.__slmTranslationSignature ??= new Map());
  if (memo.get(target) === signature) return;
  try {
    syncTranslations(target, true);
    memo.set(target, signature);
  } catch {
    /* if a translation cannot be added the Turkish text can still be signed */
  }
}

export function archivedVersions(): Version[] {
  return versionsInDir(paths.archive());
}

export function trialVersions(): Version[] {
  if (siteMode() !== 'preview') return [];
  ensureTrialVersion();
  return versionsInDir(paths.trial());
}

function byNewest(a: Version, b: Version): number {
  const za = a.openedAt ?? a.date;
  const zb = b.openedAt ?? b.date;
  return za < zb ? 1 : za > zb ? -1 : 0;
}

export const allVersions = cache((): Version[] => [...archivedVersions(), ...trialVersions()].sort(byNewest));

/**
 * Versions a reader can open. On the live site drafts are working copies and are not shown once a version
 * has been published; the preview shows everything.
 */
export function publicVersions(): Version[] {
  const all = allVersions();
  if (siteMode() !== 'live' || !all.some((v) => v.kind === 'open-for-signature')) return all;
  return all.filter((v) => v.kind !== 'draft');
}

export function getVersion(id: string): Version | null {
  if (!isValidId(id)) return null;
  return allVersions().find((s) => s.id === id) ?? null;
}

export function isOpenForSignature(version: Version): boolean {
  if (!version.intact || !version.openedAt || version.closedAt) return false;
  if (siteMode() === 'preview') return version.kind === 'trial';
  return version.kind === 'open-for-signature';
}

/** The version that can be signed right now: the trial version in preview, the editor-opened one in live mode. */
export function versionOpenForSignature(): Version | null {
  return allVersions().find(isOpenForSignature) ?? null;
}

export type VersionStatus = 'current-draft' | 'previous-draft' | 'open-for-signature' | 'closed-for-signature' | 'trial-open' | 'trial-closed';

export function versionStatus(version: Version, currentDraftId: string): VersionStatus {
  if (version.kind === 'trial') return isOpenForSignature(version) ? 'trial-open' : 'trial-closed';
  if (version.kind === 'open-for-signature') return version.closedAt ? 'closed-for-signature' : 'open-for-signature';
  return version.id === currentDraftId ? 'current-draft' : 'previous-draft';
}

/* ------------------------------------------------------------------ */
/* Content translations (news, source notes, change notes)             */
/* ------------------------------------------------------------------ */

type ContentTranslation = {
  news?: { kinds?: Record<string, string>; topics?: Record<string, string>; records?: Record<string, { title?: string; digest?: string; limit?: string }> };
  sources?: { kinds?: Record<string, string>; notes?: Record<string, { topic?: string; note?: string; limit?: string }> };
  changelog?: Record<string, string[]>;
};

function contentTranslation(locale: Locale): ContentTranslation {
  if (locale === DEFAULT_LOCALE) return {};
  try {
    return readJson<ContentTranslation>(paths.contentTranslation(locale));
  } catch {
    return {};
  }
}

/** Change history. A note without a translation is returned in Turkish, marked with its language. */
export function changelog(locale: Locale = DEFAULT_LOCALE): Change[] {
  let list: Change[];
  try {
    list = readJson<Change[]>(paths.changelog());
  } catch {
    return [];
  }
  const translation = contentTranslation(locale).changelog ?? {};
  const order: Record<string, number> = {};
  const local = list.map((record) => {
    const i = (order[record.version] = (order[record.version] ?? -1) + 1);
    const translated = translation[record.version]?.[i];
    return translated ? { ...record, digest: translated, digestLocale: locale } : { ...record, digestLocale: DEFAULT_LOCALE };
  });
  // Newest first; entries of the same day keep the reverse of the order they were written in.
  return local.reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/* ------------------------------------------------------------------ */
/* Principle addresses                                                 */
/* ------------------------------------------------------------------ */

export type PrincipleResult = {
  principle: Principle;
  /** Is the principle part of the current draft, or only of an archived version? */
  current: boolean;
  versionRef: string;
  /** The current slug, when the request used an old one. */
  canonicalSlug: string;
  /** Locale state of the text the principle was taken from (for the translation note). */
  text: LocalizedText;
};

export function findPrinciple(slug: string, locale: Locale = DEFAULT_LOCALE): PrincipleResult | null {
  if (!isValidId(slug)) return null;
  const draft = currentDraft();
  const mapping = draft.meta.principles.find((e) => e.slug === slug || (e.aliases ?? []).includes(slug));
  if (mapping) {
    const text = draftText(draft, locale);
    const principle = text.manifesto.principles.find((i) => i.id === mapping.id);
    if (principle) return { principle, current: true, versionRef: draft.meta.id, canonicalSlug: mapping.slug, text };
  }
  // Removed or merged principle: show its text from the last archived version that contained it.
  for (const version of archivedVersions().sort(byNewest)) {
    const stale = version.principles.find((e) => e.slug === slug || (e.aliases ?? []).includes(slug));
    if (!stale) continue;
    const text = versionText(version, locale);
    const principle = text.manifesto.principles.find((i) => i.id === stale.id);
    if (principle) return { principle, current: false, versionRef: version.id, canonicalSlug: stale.slug, text };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* News and source notes                                               */
/* ------------------------------------------------------------------ */

export type NewsEntry = {
  id: string;
  title: string;
  originalTitle?: string;
  publisher: string;
  link: string;
  date: string;
  kind: string;
  topics: string[];
  digest: string;
  limit?: string;
  verification?: string;
  /** Language of the title and summary; an entry without a translation is shown in Turkish. */
  textLocale?: Locale;
};

export type News = {
  lastUpdated: string;
  kinds: Record<string, { name: string; group: 'news' | 'research-opinion' }>;
  topics: Record<string, string>;
  records: NewsEntry[];
};

export function readNews(locale: Locale = DEFAULT_LOCALE): News {
  const news = readJson<News>(paths.news());
  const translation = contentTranslation(locale).news ?? {};
  const kinds = Object.fromEntries(Object.entries(news.kinds).map(([key, kind]) => [key, { ...kind, name: translation.kinds?.[key] ?? kind.name }]));
  const topics = Object.fromEntries(Object.entries(news.topics).map(([key, name]) => [key, translation.topics?.[key] ?? name]));
  const records = news.records
    .filter((k) => k.id && k.title && /^https:\/\//.test(k.link) && news.kinds[k.kind] && /^\d{4}-\d{2}(-\d{2})?$/.test(k.date))
    .map((k): NewsEntry => {
      const c = translation.records?.[k.id];
      const base = { ...k, topics: k.topics.filter((topic) => news.topics[topic]) };
      // A translation is used only when both title and summary are translated; half translations are not shown.
      if (c?.title && c?.digest) return { ...base, title: c.title, digest: c.digest, limit: k.limit ? (c.limit ?? undefined) : undefined, textLocale: locale };
      return { ...base, textLocale: DEFAULT_LOCALE };
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { ...news, kinds, topics, records };
}

export type SourceNote = { kind: string; topic?: string; note?: string; limit?: string; textLocale?: Locale };
export type SourceNotes = { kinds: Record<string, string>; notes: Record<string, SourceNote> };

export function readSourceNotes(locale: Locale = DEFAULT_LOCALE): SourceNotes {
  let base: SourceNotes;
  try {
    base = readJson<SourceNotes>(paths.sourceNotes());
  } catch {
    return { kinds: {}, notes: {} };
  }
  const translation = contentTranslation(locale).sources ?? {};
  const notes = Object.fromEntries(
    Object.entries(base.notes).map(([address, note]): [string, SourceNote] => {
      const c = translation.notes?.[address];
      if (c?.note) return [address, { kind: note.kind, topic: c.topic ?? note.topic, note: c.note, limit: note.limit ? c.limit : undefined, textLocale: locale }];
      return [address, { ...note, textLocale: DEFAULT_LOCALE }];
    }),
  );
  const kinds = Object.fromEntries(Object.entries(base.kinds).map(([key, name]) => [key, translation.kinds?.[key] ?? name]));
  return { kinds, notes };
}
