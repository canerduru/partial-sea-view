/**
 * Minimal i18n dictionary stub (en, tr).
 * Expanded in M1/M2 as UI elements are added.
 */

export type Locale = 'en' | 'tr';

export interface Translations {
  title: string;
}

const DICTIONARY: Record<Locale, Translations> = {
  en: {
    title: 'Partial Sea View',
  },
  tr: {
    title: 'Kısmi Deniz Manzarası',
  },
};

export function getTranslations(locale: Locale): Translations {
  return DICTIONARY[locale];
}
