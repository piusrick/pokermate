/** Interface languages supported at launch (see docs/SPEC.md, F9). */
export const SUPPORTED_LANGUAGES = ['en', 'zh-Hans', 'zh-Hant'] as const;

export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'en';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

export * from './poker';
export * from './chips';
export * from './nickname';
export * from './decision';
