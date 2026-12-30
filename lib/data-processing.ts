import fs from 'node:fs';
import path from 'node:path';
import { configDir, siteMode } from './settings';
import { DEFAULT_LOCALE, type Locale } from './i18n/locales';

export type Purpose = 'signature' | 'reaction' | 'suggestion' | 'comment';
export const PURPOSES: Purpose[] = ['signature', 'reaction', 'suggestion', 'comment'];

export type PurposeConfig = {
  /** Optional in the file. Without it a purpose is on, except public comments in live mode, which must be switched on explicitly. */
  enabled: boolean;
  name: string;
  description: string;
  legalBasis: string;
  basisDescription: string;
  dataCategories: string[];
  specialCategoryAssessment: string;
  consentText: string;
  consentTextVersion: string;
  retentionDays: number;
  /** Suggestions only: publish each one as an issue in the public repository (lib/github.ts). The texts must say so. */
  publishToGitHub?: boolean;
};

export type DataProcessingConfig = {
  synthetic: boolean;
  noticeVersion: string;
  noticeDate: string;
  dataController: { name: string; address: string; contactChannel: string; representative: string };
  collectionMethod: string;
  purposes: Record<Purpose, PurposeConfig>;
  session: { idleDays: number };
  securityLog: { description: string; retentionDays: number };
  backup: { description: string; retentionDays: number };
  recipients: string[];
  /** Optional public name of the hosting provider for the contact page; hosting.provider is used when it is absent. */
  hostingProvider?: string;
  hosting: { provider: string; countries: string[]; accessCountries: string[]; crossBorderTransfer: string };
  approval: { controllerApproved: boolean; approvedBy: string; date: string };
};

export const LEGAL_BASIS_NAMES: Record<string, string> = {
  'explicit-consent': 'Explicit consent',
  'legitimate-interest': 'Legitimate interest',
  other: 'Other (stated in the description)',
};

export type DataProcessingState = {
  mode: 'preview' | 'live';
  config: DataProcessingConfig | null;
  /** The notice whenever its texts are complete, also after the approval was withdrawn: people whose records are kept must still be able to read it. */
  notice: DataProcessingConfig | null;
  /** May new personal data be collected? Stays closed in live mode while the configuration is incomplete. */
  collectionOpen: boolean;
  missing: string[];
};

function isFilled(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0 && !/FILL_IN/i.test(value);
}

function isFilledList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isFilled);
}

function isPositiveDays(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

type RawPurpose = Partial<PurposeConfig> | undefined;

function isPurposeEnabled(raw: RawPurpose, purpose: Purpose, live: boolean): boolean {
  return typeof raw?.enabled === 'boolean' ? raw.enabled : !(live && purpose === 'comment');
}

const EMPTY_PURPOSE: Omit<PurposeConfig, 'enabled'> = {
  name: '',
  description: '',
  legalBasis: '',
  basisDescription: '',
  dataCategories: [],
  specialCategoryAssessment: '',
  consentText: '',
  consentTextVersion: '',
  retentionDays: 0,
};

/** Every purpose is present with an explicit `enabled`, so callers never meet a missing entry. */
function resolvePurposes(config: DataProcessingConfig, live: boolean): DataProcessingConfig {
  const purposes = {} as Record<Purpose, PurposeConfig>;
  for (const purpose of PURPOSES) {
    const raw = config.purposes?.[purpose] as RawPurpose;
    purposes[purpose] = { ...EMPTY_PURPOSE, ...raw, enabled: isPurposeEnabled(raw, purpose, live) };
  }
  return { ...config, purposes };
}

const namesGitHub = (text: unknown) => typeof text === 'string' && /github/i.test(text);

const APPROVAL_MISSING = 'Approval by the data controller (approver and date)';

/** Lists what is missing from the configuration. In live mode the forms stay closed unless this list is empty. A purpose that is switched off needs no texts. */
export function findMissing(config: Partial<DataProcessingConfig> | null, live: boolean): string[] {
  if (!config) return ['Data processing configuration not found (config/data-processing.json).'];
  const missing: string[] = [];
  const requireThat = (condition: boolean, name: string) => {
    if (!condition) missing.push(name);
  };
  requireThat(isFilled(config.noticeVersion), 'Privacy notice version');
  requireThat(isFilled(config.noticeDate), 'Privacy notice date');
  requireThat(isFilled(config.dataController?.name), 'Identity of the data controller');
  requireThat(isFilled(config.dataController?.address), 'Address of the data controller');
  requireThat(isFilled(config.dataController?.contactChannel), 'Contact channel');
  requireThat(isFilled(config.dataController?.representative), 'Representative (or "not appointed" with the reason)');
  requireThat(isFilled(config.collectionMethod), 'Method of data collection');
  for (const purpose of PURPOSES) {
    const a = config.purposes?.[purpose];
    if (a && a.enabled !== undefined && typeof a.enabled !== 'boolean') missing.push(`"${purpose}" purpose: "enabled" must be true or false`);
    if (!isPurposeEnabled(a, purpose, live)) continue;
    const on = `"${purpose}" purpose:`;
    if (!a) {
      missing.push(`${on} no definition`);
      continue;
    }
    requireThat(isFilled(a.name), `${on} name`);
    requireThat(isFilled(a.description), `${on} purpose of processing`);
    requireThat(isFilled(a.legalBasis) && a.legalBasis in LEGAL_BASIS_NAMES, `${on} legal basis`);
    requireThat(isFilled(a.basisDescription), `${on} description of the legal basis`);
    requireThat(isFilledList(a.dataCategories), `${on} data categories`);
    requireThat(isFilled(a.specialCategoryAssessment), `${on} special category assessment`);
    requireThat(isPositiveDays(a.retentionDays), `${on} retention period`);
    if (a.legalBasis === 'explicit-consent') {
      requireThat(isFilled(a.consentText), `${on} explicit consent text`);
      requireThat(isFilled(a.consentTextVersion), `${on} explicit consent text version`);
    }
    if (a.publishToGitHub) requireThat(namesGitHub(a.consentText), `${on} the consent text must name GitHub, because "publishToGitHub" is on`);
  }
  requireThat(isPositiveDays(config.session?.idleDays), 'Session retention period');
  requireThat(isFilled(config.securityLog?.description) && isPositiveDays(config.securityLog?.retentionDays), 'Security log description and retention');
  requireThat(isFilled(config.backup?.description) && isPositiveDays(config.backup?.retentionDays), 'Backup description and retention');
  requireThat(isFilledList(config.recipients), 'Recipient groups');
  requireThat(isFilled(config.hosting?.provider), 'Hosting provider');
  requireThat(isFilledList(config.hosting?.countries), 'Hosting countries');
  requireThat(isFilledList(config.hosting?.accessCountries), 'Access countries');
  requireThat(isFilled(config.hosting?.crossBorderTransfer), 'Cross-border transfer assessment');
  if (live) {
    requireThat(config.synthetic === false, 'Synthetic (sample) details must be replaced with real ones');
    requireThat(config.approval?.controllerApproved === true && isFilled(config.approval?.approvedBy) && isFilled(config.approval?.date), APPROVAL_MISSING);
  }
  return missing;
}

function readConfigFile(name: string): DataProcessingConfig | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(configDir(), name), 'utf8').replace(/^﻿/, '')) as DataProcessingConfig;
  } catch {
    return null;
  }
}

function baseConfig(): DataProcessingConfig | null {
  return readConfigFile(siteMode() === 'preview' ? 'data-processing.preview.json' : 'data-processing.json');
}

export function dataProcessingState(): DataProcessingState {
  const mode = siteMode();
  const live = mode === 'live';
  const config = baseConfig();
  const missing = findMissing(config, live);
  // Without a complete configuration no privacy notice can be shown; reading, news and sharing keep working.
  const resolved = config ? resolvePurposes(config, live) : null;
  return { mode, config: missing.length ? null : resolved, notice: missing.every((m) => m === APPROVAL_MISSING) ? resolved : null, collectionOpen: missing.length === 0, missing };
}

/** In live mode nobody is asked for consent under an unfinished translation: the notice and consent texts of a locale must be complete. */
function localeReady(config: DataProcessingConfig, locale: Locale): boolean {
  return siteMode() !== 'live' || !missingTranslations(config, locale).length;
}

/** May this browser start a new record for this purpose in this locale? True when collection is open, the purpose is switched on and the locale's texts are complete. */
export function purposeOpen(purpose: Purpose, locale: Locale = DEFAULT_LOCALE): boolean {
  const { config } = dataProcessingState();
  return !!config?.purposes[purpose].enabled && localeReady(config, locale);
}

/**
 * Retention periods in days, read even while collection is closed or the approval is withdrawn: records
 * that already exist must still expire. A period that is not a positive number is null (nothing is purged).
 */
export type RetentionPeriods = Record<Purpose | 'session' | 'securityLog' | 'backup', number | null>;

export function retentionPeriods(): RetentionPeriods | null {
  const config = baseConfig() as Partial<DataProcessingConfig> | null;
  if (!config) return null;
  const days = (value: unknown) => (isPositiveDays(value) ? (value as number) : null);
  return {
    signature: days(config.purposes?.signature?.retentionDays),
    reaction: days(config.purposes?.reaction?.retentionDays),
    suggestion: days(config.purposes?.suggestion?.retentionDays),
    comment: days(config.purposes?.comment?.retentionDays),
    session: days(config.session?.idleDays),
    securityLog: days(config.securityLog?.retentionDays),
    backup: days(config.backup?.retentionDays),
  };
}

export type ControllerContact = { name: string; address: string; contactChannel: string; hostingProvider: string | null; synthetic: boolean };

/**
 * Who runs the site and how to reach them. It does not depend on the rest of the configuration, so the
 * contact page also works for a launch without participation. Null when a field is missing and, in live
 * mode, while the details are synthetic. In preview the sample details are returned with `synthetic: true`.
 */
export function controllerContact(locale: Locale = DEFAULT_LOCALE): ControllerContact | null {
  const base = baseConfig() as Partial<DataProcessingConfig> | null;
  if (!base || (siteMode() === 'live' && base.synthetic !== false)) return null;
  const controller = base.dataController;
  if (!isFilled(controller?.name) || !isFilled(controller?.address) || !isFilled(controller?.contactChannel)) return null;
  const translation = translationFile(locale) as Partial<DataProcessingConfig> | null;
  const pick = (original: string, translated: unknown) => (isFilled(translated) ? (translated as string) : original);
  const provider = isFilled(base.hostingProvider) ? base.hostingProvider! : isFilled(base.hosting?.provider) ? base.hosting!.provider : null;
  return {
    name: pick(controller!.name, translation?.dataController?.name),
    address: pick(controller!.address, translation?.dataController?.address),
    contactChannel: pick(controller!.contactChannel, translation?.dataController?.contactChannel),
    hostingProvider: provider && pick(provider, base.hostingProvider ? translation?.hostingProvider : translation?.hosting?.provider),
    synthetic: base.synthetic !== false,
  };
}

type JsonObject = { [key: string]: unknown };

function mergeTranslation<T>(base: T, translation: unknown): T {
  if (Array.isArray(base)) return (isFilledList(translation) ? translation : base) as T;
  if (base && typeof base === 'object') {
    if (!translation || typeof translation !== 'object') return base;
    const result: JsonObject = { ...(base as JsonObject) };
    for (const [key, value] of Object.entries(translation as JsonObject)) {
      if (key in result) result[key] = mergeTranslation(result[key], value);
    }
    return result as T;
  }
  // Only texts are translated; durations, version ids and the approval come from the base configuration.
  return (typeof base === 'string' && isFilled(translation) ? translation : base) as T;
}

function translationFile(locale: Locale): JsonObject | null {
  if (locale === DEFAULT_LOCALE) return null;
  return readConfigFile(siteMode() === 'preview' ? `data-processing.preview.${locale}.json` : `data-processing.${locale}.json`) as JsonObject | null;
}

const UNTRANSLATED_KEYS = ['synthetic', 'noticeVersion', 'noticeDate', 'approval', 'session'];

/**
 * Privacy notice and consent texts in the requested locale. A translation is read from the
 * "<name>.<locale>.json" file next to the base configuration; without one the Turkish text is shown
 * and the caller is told so.
 */
export function localizedDataProcessing(config: DataProcessingConfig, locale: Locale): { config: DataProcessingConfig; textLocale: Locale } {
  if (locale === DEFAULT_LOCALE) return { config, textLocale: DEFAULT_LOCALE };
  const translation = translationFile(locale);
  if (!translation) return { config, textLocale: DEFAULT_LOCALE };
  for (const key of UNTRANSLATED_KEYS) delete translation[key];
  const local = mergeTranslation(config, translation);
  // The legal basis and the consent text version cannot be changed by a translation.
  for (const purpose of PURPOSES) {
    local.purposes[purpose] = { ...local.purposes[purpose], enabled: config.purposes[purpose].enabled, publishToGitHub: config.purposes[purpose].publishToGitHub, legalBasis: config.purposes[purpose].legalBasis, consentTextVersion: config.purposes[purpose].consentTextVersion, retentionDays: config.purposes[purpose].retentionDays };
  }
  return { config: local, textLocale: locale };
}

/**
 * Text fields of the live configuration that have no translation in a locale, as "purposes.signature.consentText"
 * paths. Switched-off purposes are skipped. Used by the launch check.
 */
export function missingTranslations(config: DataProcessingConfig, locale: Locale): string[] {
  if (locale === DEFAULT_LOCALE) return [];
  const translation = translationFile(locale);
  if (!translation) return ['the whole file'];
  const missing: string[] = [];
  const walk = (base: unknown, translated: unknown, at: string) => {
    if (typeof base === 'string') {
      if (base.trim() && !isFilled(translated)) missing.push(at);
    } else if (Array.isArray(base)) {
      if (!isFilledList(translated) || (translated as unknown[]).length !== base.length) missing.push(at);
    } else if (base && typeof base === 'object') {
      for (const [key, value] of Object.entries(base)) {
        if (!at && UNTRANSLATED_KEYS.includes(key)) continue;
        if (key === 'legalBasis' || key === 'consentTextVersion') continue;
        walk(value, (translated as JsonObject | undefined)?.[key], at ? `${at}.${key}` : key);
      }
    }
  };
  const purposes = Object.fromEntries(PURPOSES.filter((p) => config.purposes[p].enabled).map((p) => [p, config.purposes[p]]));
  walk({ ...config, purposes }, translation, '');
  // A translation that still promises privacy must not collect consent for publication.
  const translated = translation.purposes as Partial<Record<Purpose, Partial<PurposeConfig>>> | undefined;
  if (purposes.suggestion?.publishToGitHub && !namesGitHub(translated?.suggestion?.consentText)) missing.push('purposes.suggestion.consentText (must name GitHub)');
  return missing;
}

/** What a form needs to know about one purpose. */
export type NoticePurpose = { name: string; description: string; consentRequired: boolean; consentText: string; consentTextVersion: string; retentionDays: number; published: boolean };

/** The short privacy summary shown next to forms; safe to send to the browser. */
export type NoticeSummary = {
  collectionOpen: boolean;
  synthetic: boolean;
  noticeVersion: string;
  dataController: string;
  /** Language of the notice and consent text; Turkish when there is no translation. */
  textLocale: Locale;
  /** Only the purposes that are switched on; a missing key means the purpose is closed. */
  purposes: Partial<Record<Purpose, NoticePurpose>>;
} | null;

export function noticeSummary(locale: Locale = DEFAULT_LOCALE): NoticeSummary {
  const status = dataProcessingState();
  if (!status.config || !localeReady(status.config, locale)) return null;
  const { config, textLocale } = localizedDataProcessing(status.config, locale);
  const purposes: Partial<Record<Purpose, NoticePurpose>> = {};
  for (const purpose of PURPOSES) {
    const a = config.purposes[purpose];
    if (!a.enabled) continue;
    purposes[purpose] = {
      name: a.name,
      description: a.description,
      consentRequired: a.legalBasis === 'explicit-consent',
      consentText: a.consentText,
      consentTextVersion: a.consentTextVersion,
      retentionDays: a.retentionDays,
      published: a.publishToGitHub === true,
    };
  }
  return { collectionOpen: true, synthetic: config.synthetic, noticeVersion: config.noticeVersion, dataController: config.dataController.name, textLocale, purposes };
}
