import { getLocales } from 'expo-localization';
import { I18n, type TranslateOptions } from 'i18n-js';

import en from './en.json';
import tr from './tr.json';

export type Language = 'en' | 'tr';

export const i18n = new I18n({ en, tr });
i18n.enableFallback = true;
i18n.defaultLocale = 'en';
i18n.locale = deviceLanguage();

export function deviceLanguage(): Language {
  return getLocales()[0]?.languageCode === 'tr' ? 'tr' : 'en';
}

export function t(key: string, options?: TranslateOptions): string {
  return i18n.t(key, options);
}
