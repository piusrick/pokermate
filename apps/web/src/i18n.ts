import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Language } from '@pokermate/shared';
import en from '../../../locales/en/common.json';
import zhHans from '../../../locales/zh-Hans/common.json';
import zhHant from '../../../locales/zh-Hant/common.json';
import { loadLanguage, saveLanguage } from './language';
import { storeLanguage } from './db/settings';

export const resources = {
  en: { common: en },
  'zh-Hans': { common: zhHans },
  'zh-Hant': { common: zhHant },
} as const;

export function createI18n(initial: Language = loadLanguage()) {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources,
    lng: initial,
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LANGUAGES],
    load: 'currentOnly',
    defaultNS: 'common',
    ns: ['common'],
    interpolation: { escapeValue: false }, // React already escapes output
    initAsync: false,
  });
  return instance;
}

export function applyLanguage(language: Language): void {
  document.documentElement.lang = language;
  saveLanguage(language);
  void storeLanguage(language);
}
