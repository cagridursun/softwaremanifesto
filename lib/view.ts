import { notFound } from 'next/navigation';
import { publicSiteUrl } from './settings';
import type { Metadata } from 'next';
import { dataProcessingState, purposeOpen } from './data-processing';
import { withPublishedSuggestions } from './i18n/published-suggestions';
import { withoutComments } from './i18n/without-comments';
import { DEFAULT_LOCALE, type Locale, type Dictionary, b, isLocale, enabledLocales, OG_LOCALE, dictionary, displayVersion, routePath } from './i18n';
import { type CurrentDraft, type Manifesto, type Version, type VersionStatus, type LocalizedText, allVersions, currentDraft, versionOpenForSignature, versionText, draftText } from './content';
import { blockPlainText } from './markdown';
import { splitSentences } from './text';

/** Validates the locale route param; an unpublished or unknown locale yields a 404. */
export function resolveLocale(value: string): Locale {
  if (!isLocale(value) || !enabledLocales().includes(value)) notFound();
  return value;
}

/** The dictionary for pages: texts that describe comments or private suggestions are replaced when the configuration says otherwise. */
export function siteDictionary(locale: Locale): Dictionary {
  const s = dictionary(locale);
  const purposes = dataProcessingState().config?.purposes;
  const comments = !!purposes?.comment.enabled;
  const base = comments ? s : withoutComments(locale, s);
  return purposes?.suggestion.publishToGitHub ? withPublishedSuggestions(locale, base, comments) : base;
}

export type PageState = {
  locale: Locale;
  s: Dictionary;
  draft: CurrentDraft;
  /** The current text in this locale (Turkish when there is no translation). */
  text: LocalizedText;
  /** The version that can be signed right now (the trial version in preview). */
  open: Version | null;
  /** The immutable copy of the open version in this locale. */
  openText: LocalizedText | null;
  /** Is the text on this page the same as the open version's text in this locale? */
  thisTextOpen: boolean;
  /** True in live mode when the editor-opened version equals the Turkish text on the home page. */
  liveOpenForSignature: boolean;
  /** A version with this very text that was open for signature and has been closed. */
  closedVersion: Version | null;
  /** Can a signature be given on this page right now? Drives every call to sign. */
  canSign: boolean;
  /** Short status label, e.g. "Draft 1.0". */
  versionLabel: string;
};

/** Whether a version can be signed in a locale: without a current translation only the Turkish text is signable. */
export function signableInLocale(text: LocalizedText): boolean {
  return text.status === 'original' || text.status === 'current';
}

export function pageState(locale: Locale = DEFAULT_LOCALE): PageState {
  const s = siteDictionary(locale);
  const draft = currentDraft();
  const text = draftText(draft, locale);
  const open = versionOpenForSignature();
  const openText = open ? versionText(open, locale) : null;
  const sameOriginal = !!open && open.contentHash === draft.digest;
  const thisTextOpen = sameOriginal && !!openText && signableInLocale(text) && signableInLocale(openText) && openText.digest === text.digest;
  const liveOpenForSignature = sameOriginal && open!.kind === 'open-for-signature';
  const signingOpen = purposeOpen('signature', locale);
  const closedVersion = open ? null : (allVersions().find((v) => v.kind === 'open-for-signature' && v.closedAt && v.contentHash === draft.digest) ?? null);
  const published = liveOpenForSignature ? open : closedVersion;
  return {
    locale,
    s,
    draft,
    text,
    open,
    openText,
    thisTextOpen,
    liveOpenForSignature,
    closedVersion,
    canSign: thisTextOpen && signingOpen,
    versionLabel: published
      ? b(published === open && signingOpen ? s.label.openForSignature : s.versions.version, { version: displayVersion(published.id) })
      : b(s.label.draft, { version: displayVersion(draft.meta.id) }),
  };
}

/** Short description of the manifesto: the first sentence of the last intro paragraph. Derived from the text, never written separately. */
export function manifestoSummary(manifesto: Manifesto): { digest: string; quoteIndex: number } {
  const paragraphs = manifesto.intro.map(blockPlainText).filter(Boolean);
  const digest = splitSentences(paragraphs[paragraphs.length - 1] ?? '')[0] ?? manifesto.title;
  return { digest, quoteIndex: Math.max(0, manifesto.introSentences.indexOf(digest)) };
}

/** hreflang and canonical links. Only produced when a public address is configured. */
export function pageAlternates(locale: Locale, address: string): { canonical: string; languages: Record<string, string> } | undefined {
  if (!publicSiteUrl()) return undefined;
  const languages: Record<string, string> = Object.fromEntries(enabledLocales().map((d) => [d, routePath(d, address)]));
  languages['x-default'] = routePath(DEFAULT_LOCALE, address);
  return { canonical: routePath(locale, address), languages };
}

/** Title, description, canonical links and sharing data of an inner page. Without this a shared link would preview as the home page. */
export function pageMetadata(locale: Locale, address: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: pageAlternates(locale, address),
    openGraph: {
      type: 'website',
      locale: OG_LOCALE[locale],
      siteName: dictionary(locale).site.name,
      title,
      description,
      url: publicSiteUrl() ? routePath(locale, address) : undefined,
      images: [{ url: `/${locale}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** Name of a version status in the interface locale. */
export function statusName(s: Dictionary, status: VersionStatus): string {
  const names: Record<VersionStatus, string> = {
    'current-draft': s.versions.statusCurrentDraft,
    'previous-draft': s.versions.statusPreviousDraft,
    'open-for-signature': s.versions.statusOpen,
    'closed-for-signature': s.versions.statusClosed,
    'trial-open': s.versions.statusTrialOpen,
    'trial-closed': s.versions.statusTrialClosed,
  };
  return names[status];
}

/** Reading time of the whole text at about 200 words a minute. */
export function readingMinutes(manifesto: Manifesto): number {
  const blocks = [...manifesto.intro, ...manifesto.principles.flatMap((p) => p.blocks), ...manifesto.sections.flatMap((x) => x.blocks)];
  const words = blocks.map(blockPlainText).join(' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
