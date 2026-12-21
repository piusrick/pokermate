import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '@pokermate/shared';
import { resources } from './allLocales';
import twTerms from '../../../data/locales/tw-terms.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const flat = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lng) => [lng, flatten(resources[lng].common as Tree)]),
);
const englishKeys = Object.keys(flat.en ?? {}).sort();

describe('locale files', () => {
  it('has a translation file for every supported language', () => {
    expect(Object.keys(resources).sort()).toEqual([...SUPPORTED_LANGUAGES].sort());
  });

  it.each(SUPPORTED_LANGUAGES)('%s has exactly the same keys as English', (lng) => {
    expect(Object.keys(flat[lng] ?? {}).sort()).toEqual(englishKeys);
  });

  it.each(SUPPORTED_LANGUAGES)('%s has no empty strings', (lng) => {
    const empty = Object.entries(flat[lng] ?? {}).filter(([, v]) => v.trim() === '');
    expect(empty).toEqual([]);
  });

  it('Chinese files are actually translated (subtitle differs from English)', () => {
    expect(flat['zh-Hans']?.['shell.subtitle']).not.toBe(flat.en?.['shell.subtitle']);
    expect(flat['zh-Hant']?.['shell.subtitle']).not.toBe(flat.en?.['shell.subtitle']);
    expect(flat['zh-Hans']?.['shell.subtitle']).not.toBe(flat['zh-Hant']?.['shell.subtitle']);
  });

  it('Traditional Chinese uses the Taiwan word list (data/locales/tw-terms.json)', () => {
    const found = Object.entries(flat['zh-Hant'] ?? {}).flatMap(([key, text]) =>
      twTerms.terms
        .filter((t) => text.includes(t.avoid))
        .map((t) => `${key}: ${t.avoid} → ${t.use}`),
    );
    expect(found).toEqual([]);
    expect(twTerms.terms.length).toBeGreaterThan(10);
  });
});
