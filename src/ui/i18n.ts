/**
 * Minimal i18n dictionary (en, tr) for M1.
 */

export type Locale = 'en' | 'tr';

export interface Translations {
  title: string;
  seaViewLabel: string;
  tapHint: string;
  completeTitle: string;
  resetButton: string;
  loading: string;
}

const DICTIONARY: Record<Locale, Translations> = {
  en: {
    title: 'Partial Sea View',
    seaViewLabel: 'Sea View',
    tapHint: 'Click or tap the wall to break it',
    completeTitle: '100% Sea View!',
    resetButton: 'Reset Wall',
    loading: 'Loading...',
  },
  tr: {
    title: 'Kısmi Deniz Manzarası',
    seaViewLabel: 'Deniz Manzarası',
    tapHint: 'Kırmak için duvara tıkla veya dokun',
    completeTitle: '%100 Deniz Manzarası!',
    resetButton: 'Duvarı Sıfırla',
    loading: 'Yükleniyor...',
  },
};

export function getTranslations(locale: Locale): Translations {
  return DICTIONARY[locale];
}
