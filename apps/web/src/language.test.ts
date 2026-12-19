import { beforeEach, describe, expect, it } from 'vitest';
import {
  LANGUAGE_STORAGE_KEY,
  detectLanguage,
  loadLanguage,
  matchBrowserLanguage,
  saveLanguage,
} from './language';

describe('matchBrowserLanguage', () => {
  it.each([
    ['en-AU', 'en'],
    ['en', 'en'],
    ['zh-CN', 'zh-Hans'],
    ['zh-SG', 'zh-Hans'],
    ['zh-Hans-CN', 'zh-Hans'],
    ['zh', 'zh-Hans'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-MO', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh-Hant-HK', 'zh-Hant'],
    ['fr-FR', null],
  ])('maps %s to %s', (tag, expected) => {
    expect(matchBrowserLanguage(tag)).toBe(expected);
  });
});

describe('detectLanguage', () => {
  it('uses the first browser language the app supports', () => {
    expect(detectLanguage(['fr-FR', 'zh-TW', 'en'])).toBe('zh-Hant');
  });

  it('falls back to English', () => {
    expect(detectLanguage(['de-DE'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});

describe('saved language', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips through localStorage', () => {
    saveLanguage('zh-Hans');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('zh-Hans');
    expect(loadLanguage()).toBe('zh-Hans');
  });

  it('ignores an invalid saved value', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'klingon');
    expect(['en', 'zh-Hans', 'zh-Hant']).toContain(loadLanguage());
  });
});
