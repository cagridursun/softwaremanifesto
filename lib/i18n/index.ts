import { de } from './de';
import type { Locale } from './locales';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { nl } from './nl';
import { type Dictionary, tr } from './tr';

const DICTIONARIES: Record<Locale, Dictionary> = { tr, en, es, fr, nl, de };

export function dictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? tr;
}

export type { Dictionary } from './tr';
export * from './format';
export * from './locales';

/** Dictionary sections used by browser components; only the active locale is sent with the page. */
export type ClientDictionary = Pick<Dictionary, 'site' | 'label' | 'translation' | 'comments' | 'consent' | 'signature' | 'code' | 'suggestion' | 'manager' | 'sharing' | 'error' | 'notFound'>;

export function clientDictionary(s: Dictionary): ClientDictionary {
  const { site, label, translation, comments, consent, signature, code, suggestion, manager, sharing, error, notFound } = s;
  return { site, label, translation, comments, consent, signature, code, suggestion, manager, sharing, error, notFound };
}
