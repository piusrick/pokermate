import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { PokerMateDB, setDatabase } from './db/database';
import { inlineRunner } from './game/botRunner';
import { setGameDeps, useGame } from './game/store';
import { createI18n } from './i18n';

let dbCount = 0;

/** A fresh in-memory database and a game store that runs bots inline with no delays. */
export function freshGame(seedBase = Number(process.env.TEST_SEED ?? 1)): PokerMateDB {
  const database = new PokerMateDB(`test-${++dbCount}`);
  setDatabase(database);
  let n = seedBase * 1000;
  const seed = () => (++n).toString(16).padStart(32, '0');
  setGameDeps({ runner: inlineRunner, wait: () => Promise.resolve(), seed });
  useGame.getState().reset();
  return database;
}

export function renderWithApp(ui: ReactNode, path = '/') {
  const i18n = createI18n('en');
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </I18nextProvider>,
  );
}
