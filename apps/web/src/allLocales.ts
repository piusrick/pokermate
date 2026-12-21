import en from '../../../locales/en/common.json';
import zhHans from '../../../locales/zh-Hans/common.json';
import zhHant from '../../../locales/zh-Hant/common.json';

/** Every language at once, for tests. The app loads only the language in use (see i18n.ts). */
export const resources = {
  en: { common: en },
  'zh-Hans': { common: zhHans },
  'zh-Hant': { common: zhHant },
} as const;
