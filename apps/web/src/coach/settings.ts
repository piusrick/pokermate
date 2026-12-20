import { create } from 'zustand';
import { db, SCHEMA_VERSION } from '../db/database';
import { loadLanguage } from '../language';

export const COACH_MODES = ['off', 'onRequest', 'always', 'review'] as const;
export type CoachMode = (typeof COACH_MODES)[number];

/** "Always show" is the default (docs/SPEC.md F10). */
export const DEFAULT_COACH_MODE: CoachMode = 'always';

interface CoachSettings {
  mode: CoachMode;
  loaded: boolean;
  load: () => Promise<void>;
  setMode: (mode: CoachMode) => Promise<void>;
}

const isMode = (m: unknown): m is CoachMode => COACH_MODES.includes(m as CoachMode);

/** The coach mode, remembered in the Dexie settings record. */
export const useCoachSettings = create<CoachSettings>()((set) => ({
  mode: DEFAULT_COACH_MODE,
  loaded: false,
  async load() {
    try {
      const s = await db().settings.get('settings');
      set({ mode: isMode(s?.coachMode) ? s.coachMode : DEFAULT_COACH_MODE, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  async setMode(mode) {
    set({ mode });
    try {
      const d = db();
      await d.transaction('rw', d.settings, async () => {
        const s = await d.settings.get('settings');
        await d.settings.put({
          ...(s ?? { id: 'settings', schemaVersion: SCHEMA_VERSION, language: loadLanguage() }),
          coachMode: mode,
        });
      });
    } catch {
      // Best effort: storage can be blocked by privacy settings.
    }
  },
}));
