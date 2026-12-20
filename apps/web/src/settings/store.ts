import { create } from 'zustand';
import { db, SCHEMA_VERSION, type SettingsRecord } from '../db/database';
import { loadLanguage } from '../language';
import { MAX_BOT_DELAY_MS, MAX_STACK_BB, MIN_STACK_BB } from '../game/setup';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const MOTIONS = ['normal', 'fast', 'off'] as const;
export type Motion = (typeof MOTIONS)[number];

/** Preferences from the spec's F9 list (language and coach mode keep their own stores). */
export interface Preferences {
  theme: Theme;
  fourColour: boolean;
  motion: Motion;
  sound: boolean;
  /** Defaults for a new game in Play setup. */
  defaultStackBb: number;
  defaultBotDelayMs: number;
  /** Shown to friends in private rooms (M6). */
  nickname: string;
  /** When the player confirmed they are 18 or over (ISO time), or null before first run. */
  ageConfirmedAt: string | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  fourColour: false,
  motion: 'normal',
  sound: false,
  defaultStackBb: 100,
  defaultBotDelayMs: 800,
  nickname: '',
  ageConfirmedAt: null,
};

export const NICKNAME_MAX = 20;

/** Trim, drop control characters and cut to 20 characters; null when nothing is left. */
export function cleanNickname(raw: string): string | null {
  const s = raw
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
  const chars = [...s].slice(0, NICKNAME_MAX).join('');
  return chars.length ? chars : null;
}

const clamp = (x: unknown, lo: number, hi: number, d: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.round(Math.min(hi, Math.max(lo, x))) : d;

/** Read preferences from a stored record, falling back to defaults for anything missing or odd. */
export function fromRecord(r: Partial<SettingsRecord> | undefined): Preferences {
  const p = r?.preferences ?? {};
  return {
    theme: THEMES.includes(p.theme as Theme) ? (p.theme as Theme) : DEFAULT_PREFERENCES.theme,
    fourColour: p.fourColour === true,
    motion: MOTIONS.includes(p.motion as Motion) ? (p.motion as Motion) : 'normal',
    sound: p.sound === true,
    defaultStackBb: clamp(p.defaultStackBb, MIN_STACK_BB, MAX_STACK_BB, 100),
    defaultBotDelayMs: clamp(p.defaultBotDelayMs, 0, MAX_BOT_DELAY_MS, 800),
    nickname: typeof p.nickname === 'string' ? (cleanNickname(p.nickname) ?? '') : '',
    ageConfirmedAt: typeof p.ageConfirmedAt === 'string' ? p.ageConfirmedAt : null,
  };
}

interface SettingsState extends Preferences {
  loaded: boolean;
  load: () => Promise<void>;
  set: (patch: Partial<Preferences>) => Promise<void>;
}

/** Apply the theme and motion choices to the page (a class and a data attribute on <html>). */
export function applyToDocument(p: Pick<Preferences, 'theme' | 'motion'>): void {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  const dark =
    p.theme === 'dark' ||
    (p.theme === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', Boolean(dark));
  root.dataset.motion = p.motion;
}

export const useSettings = create<SettingsState>()((setState, get) => ({
  ...DEFAULT_PREFERENCES,
  loaded: false,
  async load() {
    try {
      const r = await db().settings.get('settings');
      const prefs = fromRecord(r);
      setState({ ...prefs, loaded: true });
      applyToDocument(prefs);
    } catch {
      setState({ loaded: true });
    }
  },
  async set(patch) {
    const next = fromRecord({ preferences: { ...pick(get()), ...patch } });
    setState(next);
    applyToDocument(next);
    try {
      const d = db();
      await d.transaction('rw', d.settings, async () => {
        const s = await d.settings.get('settings');
        await d.settings.put({
          ...(s ?? { id: 'settings', schemaVersion: SCHEMA_VERSION, language: loadLanguage() }),
          preferences: next,
        });
      });
    } catch {
      // Best effort: storage can be blocked by privacy settings.
    }
  },
}));

function pick(s: Preferences): Preferences {
  return {
    theme: s.theme,
    fourColour: s.fourColour,
    motion: s.motion,
    sound: s.sound,
    defaultStackBb: s.defaultStackBb,
    defaultBotDelayMs: s.defaultBotDelayMs,
    nickname: s.nickname,
    ageConfirmedAt: s.ageConfirmedAt,
  };
}

/** Tests start from the defaults. */
export function resetSettingsStore(): void {
  useSettings.setState({ ...DEFAULT_PREFERENCES, loaded: false });
}
