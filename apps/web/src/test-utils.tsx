import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import type { Action, Language } from '@pokermate/shared';
import { legalActions } from '@pokermate/engine';
import { db, PokerMateDB, setDatabase } from './db/database';
import { defaultSetup, HERO_SEAT } from './game/setup';
import type { StoredHand } from './game/summary';
import { inlineRunner } from './game/botRunner';
import { setGameDeps, useGame } from './game/store';
import { createI18n } from './i18n';
import { resources } from './allLocales';
import { resetRangePacks } from './drills/packs';
import { resetSettingsStore } from './settings/store';

let dbCount = 0;

/** A fresh in-memory database and a game store that runs bots inline with no delays. */
export function freshGame(seedBase = Number(process.env.TEST_SEED ?? 1)): PokerMateDB {
  const database = new PokerMateDB(`test-${++dbCount}`);
  setDatabase(database);
  let n = seedBase * 1000;
  const seed = () => (++n).toString(16).padStart(32, '0');
  // A clock that ticks one second per call, so hands never share a start time.
  let tick = Date.parse('2026-12-01T00:00:00Z');
  const now = () => new Date((tick += 1000)).toISOString();
  setGameDeps({ runner: inlineRunner, wait: () => Promise.resolve(), seed, now });
  useGame.getState().reset();
  resetRangePacks();
  resetSettingsStore();
  return database;
}

export function renderWithApp(ui: ReactNode, path = '/', language: Language = 'en') {
  const i18n = createI18n(language, resources);
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </I18nextProvider>,
  );
}

/**
 * Play `count` hands against the bots with a simple hero (check when free, call otherwise,
 * fold every third decision), starting a session if none is running. Returns the stored hands.
 */
export async function playHands(count: number): Promise<StoredHand[]> {
  const g = () => useGame.getState();
  const fresh = g().status !== 'playing';
  if (fresh) await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    if (i > 0 || !fresh) await g().nextHand();
    let n = 0;
    while (g().hand?.status === 'betting' && g().hand?.toAct === HERO_SEAT) {
      const legal = legalActions(g().hand!)!;
      const action: Action = legal.canCheck
        ? { type: 'check' }
        : n % 3 === 2
          ? { type: 'fold' }
          : legal.call
            ? { type: 'call', amount: legal.call.amount }
            : { type: 'allIn', to: legal.allIn!.to };
      n++;
      await g().act(action);
    }
    ids.push(g().hand!.config.meta.id);
  }
  const stored = await db().hands.bulkGet(ids);
  return stored.filter((h): h is StoredHand => h !== undefined);
}
