import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Language } from '@pokermate/shared';
import { loadLanguage, saveLanguage } from './language';
import { storeLanguage } from './db/settings';

type Bundle = Record<string, unknown>;

/** Each language's text is its own file, loaded only when that language is used. */
const LOADERS: Record<Language, () => Promise<{ default: Bundle }>> = {
  en: () => import('../../../locales/en/common.json'),
  'zh-Hans': () => import('../../../locales/zh-Hans/common.json'),
  'zh-Hant': () => import('../../../locales/zh-Hant/common.json'),
};

export async function loadBundle(language: Language): Promise<Bundle> {
  return (await LOADERS[language]()).default;
}

export function createI18n(
  initial: Language = loadLanguage(),
  resources: Partial<Record<Language, { common: Bundle }>> = {},
) {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources,
    lng: initial,
    fallbackLng: false,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    load: 'currentOnly',
    defaultNS: 'common',
    ns: ['common'],
    interpolation: { escapeValue: false }, // React already escapes output
    initAsync: false,
  });
  return instance;
}

/**
 * Switch language, loading its text first if needed. When the text is already loaded the
 * switch happens straight away (no wait), so the screen never shows a mix of languages.
 */
export function switchLanguage(i18n: I18n, language: Language): Promise<unknown> {
  if (i18n.hasResourceBundle(language, 'common')) return i18n.changeLanguage(language);
  return loadBundle(language).then((bundle) => {
    i18n.addResourceBundle(language, 'common', bundle);
    return i18n.changeLanguage(language);
  });
}

export function applyLanguage(language: Language): void {
  document.documentElement.lang = language;
  saveLanguage(language);
  void storeLanguage(language);
}
