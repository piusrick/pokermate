import { DEFAULT_LANGUAGE, type Language, isLanguage } from '@pokermate/shared';

/**
 * Where the language choice lives until Dexie arrives in M2 (see docs/DECISIONS.md).
 * M2 moves it into the Dexie `settings` record.
 */
export const LANGUAGE_STORAGE_KEY = 'pokermate.lang';

/** Map a browser language tag (e.g. "zh-TW") to one of the app's languages. */
export function matchBrowserLanguage(tag: string): Language | null {
  const lower = tag.toLowerCase();
  if (lower === 'zh-hant' || /^zh-(tw|hk|mo)\b/.test(lower) || lower.startsWith('zh-hant-')) {
    return 'zh-Hant';
  }
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-Hans';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return null;
}

export function detectLanguage(browserLanguages: readonly string[]): Language {
  for (const tag of browserLanguages) {
    const match = matchBrowserLanguage(tag);
    if (match) return match;
  }
  return DEFAULT_LANGUAGE;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // e.g. storage blocked by browser privacy settings
  }
}

/** The language saved on this device, or null if none was saved. */
export function savedLanguage(): Language | null {
  const saved = storage()?.getItem(LANGUAGE_STORAGE_KEY);
  return isLanguage(saved) ? saved : null;
}

export function loadLanguage(): Language {
  return savedLanguage() ?? detectLanguage(globalThis.navigator?.languages ?? []);
}

export function saveLanguage(language: Language): void {
  try {
    storage()?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Saving is best effort; the choice still applies for this visit.
  }
}
