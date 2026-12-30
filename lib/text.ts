export { formatNumber, formatDate } from './i18n/format';

/** Splits text into sentences; used for the quote options of the share card. Works for every site locale. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[\p{Lu}"“„«¿¡])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export const ID_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._-]{0,79}$/;

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value) && !value.includes('..');
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Status and kind names used by the editor CLI. The site interface reads them from the dictionaries. */
export const STATUS_NAMES: Record<string, string> = {
  'under-review': 'Under review',
  'in-consideration': 'In consideration',
  accepted: 'Accepted',
  'not-included': 'Not included',
};

export const SUGGESTION_KINDS: Record<string, string> = {
  'new-principle': 'New principle',
  'improve-principle': 'Improve an existing principle',
  feedback: 'Feedback',
};
