import { isLanguage, type Language } from '@pokermate/shared';
import { db, SCHEMA_VERSION } from './database';

/**
 * The language lives in the Dexie `settings` record. localStorage keeps a copy so the
 * first screen draws in the right language before IndexedDB has opened (docs/DECISIONS.md).
 */
export async function loadStoredLanguage(): Promise<Language | null> {
  try {
    const s = await db().settings.get('settings');
    return isLanguage(s?.language) ? s.language : null;
  } catch {
    return null;
  }
}

export async function storeLanguage(language: Language): Promise<void> {
  try {
    const d = db();
    await d.transaction('rw', d.settings, async () => {
      const s = await d.settings.get('settings');
      await d.settings.put({
        ...(s ?? { id: 'settings', schemaVersion: SCHEMA_VERSION }),
        language,
      });
    });
  } catch {
    // Best effort: storage can be blocked by privacy settings.
  }
}
