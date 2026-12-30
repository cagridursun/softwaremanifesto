export const COMMENT_LIMITS = { min: 2, max: 500 };

/** Why a comment is reported or hidden. Shared by the public form, the API and the editor tool. */
export const REPORT_REASONS = ['personal-data', 'harassment', 'illegal', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 500;

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);
}

/** These two cannot be judged without an explanation. */
export function reportNoteRequired(reason: ReportReason): boolean {
  return reason === 'illegal' || reason === 'other';
}

/** Public comments carry no links: they are the most common route for spam and phishing. */
export function containsLink(text: string): boolean {
  const withoutProductNames = text.replace(/\b(?:(?:asp|vb|ado)\.net|socket\.io)\b/gi, '');
  return /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|ly|co|me|info|xyz|ru|tk|app|dev|link|tr|eu|biz|shop|online|click)\b)/i.test(withoutProductNames);
}
