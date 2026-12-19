import { describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, isLanguage } from './index';

describe('shared languages', () => {
  it('lists English, Simplified Chinese and Traditional Chinese', () => {
    expect(SUPPORTED_LANGUAGES).toEqual(['en', 'zh-Hans', 'zh-Hant']);
  });

  it('defaults to English', () => {
    expect(DEFAULT_LANGUAGE).toBe('en');
  });

  it('recognises only supported language codes', () => {
    expect(isLanguage('zh-Hant')).toBe(true);
    expect(isLanguage('zh-TW')).toBe(false);
    expect(isLanguage(42)).toBe(false);
  });
});
