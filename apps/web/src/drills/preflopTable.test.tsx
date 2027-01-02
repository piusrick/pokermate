import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { applyAction, arrangeDeck, createHand, parseCards, playerView } from '@pokermate/engine';
import type { Action, Card } from '@pokermate/shared';
import { App } from '../App';
import { defaultSetup } from '../game/setup';
import { useGame } from '../game/store';
import { freshGame, renderWithApp } from '../test-utils';
import { STARTER_PACK } from './packs';
import { PreflopLookup } from './PreflopLookup';
import { chooseChart, lookupForHand, lookupOf } from './preflopTable';

/** The hero in seat 0 with A-J offsuit; `button` decides the hero's position. */
function view(tableSize: number, button: number, ...actions: Action[]) {
  const config = {
    tableSize,
    buttonSeat: button,
    smallBlind: 150,
    bigBlind: 300,
    seats: Array.from({ length: tableSize }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === 0,
      stack: 30_000,
    })),
  };
  let s = createHand(config, {
    deck: arrangeDeck(config, { 0: parseCards('Ah Jd') as Card[] }, []),
  });
  for (const a of actions) {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return playerView(s, 0);
}
const fold: Action = { type: 'fold' };
const open: Action = { type: 'raise', to: 750 };
const look = (...args: Parameters<typeof view>) => lookupForHand(STARTER_PACK, view(...args))!;

describe('which preflop table to show', () => {
  it('reaches every chart in the starter pack', () => {
    for (const chart of STARTER_PACK.charts) {
      const c = chooseChart(STARTER_PACK, lookupOf(chart))!;
      expect(c.chart.id).toBe(chart.id);
      expect(c.seats).toContain(chart.spot.heroPos);
    }
  });

  it('offers only raisers who act before the seat, and keeps the seat when the situation changes', () => {
    const c = chooseChart(STARTER_PACK, { situation: 'vsOpen', seat: 'CO', opener: 'BTN' })!;
    expect(c.lookup.seat).toBe('CO');
    expect(c.openers).toEqual(['UTG', 'HJ']);
    expect(c.openers).toContain(c.lookup.opener);
    expect(chooseChart(STARTER_PACK, { ...c.lookup, situation: 'vs3bet' })!.chart.id).toBe(
      'vs3bet-CO',
    );
    expect(chooseChart({ ...STARTER_PACK, charts: [] }, c.lookup)).toBeNull();
  });

  it('follows the hand in progress: first in, facing an open, facing a 3-bet', () => {
    expect(look(6, 0, fold, fold, fold)).toEqual({
      lookup: { situation: 'open', seat: 'BTN', opener: null },
      hand: 'AJo',
      realSeat: null,
      noTable: false,
    });
    expect(look(6, 0, fold, open, fold).lookup).toEqual({
      situation: 'vsOpen',
      seat: 'BTN',
      opener: 'HJ',
    });
    const threeBet = look(6, 0, fold, fold, fold, open, { type: 'raise', to: 2700 }, fold);
    expect(threeBet.lookup).toEqual({ situation: 'vs3bet', seat: 'BTN', opener: null });
  });

  it('says when no table fits, and names the nearest seat at a bigger table', () => {
    const limped = look(6, 0, { type: 'call', amount: 300 }, fold, fold);
    expect(limped.noTable).toBe(true);
    expect(limped.lookup.seat).toBe('BTN');
    // Eight seats, the hero second to act.
    const eight = look(8, 4, fold);
    expect(eight.realSeat).toBe('UTG+1');
    expect(eight.lookup).toEqual({ situation: 'open', seat: 'UTG', opener: null });
    // The big blind is never first in.
    const c = chooseChart(STARTER_PACK, look(6, 4).lookup)!;
    expect(c.lookup).toMatchObject({ situation: 'vsOpen', seat: 'BB' });
  });
});

describe('the preflop table', () => {
  beforeEach(() => void freshGame());
  afterEach(cleanup);

  it('opens from Drills and answers for a seat, a raiser and a hand', async () => {
    renderWithApp(<App />, '/drills');
    fireEvent.click(await screen.findByRole('link', { name: 'Open preflop table' }));
    await screen.findByRole('heading', { level: 1, name: 'Preflop table' });
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
    await screen.findByRole('button', { name: 'Nobody has raised' });
    press('UTG');
    press(/^72o:/);
    expect(screen.getByTestId('lookup-answer').textContent).toBe('72o: Fold 100%');
    press(/^AA:/);
    expect(screen.getByTestId('lookup-answer').textContent).toBe('AA: Open 100%');
    press('Someone raised');
    const raiser = within(screen.getByRole('group', { name: 'Who raised' }));
    expect(raiser.getAllByRole('button').length).toBeGreaterThan(0);
    press('BB');
    fireEvent.click(raiser.getByRole('button', { name: 'BTN' }));
    expect(screen.getByRole('table').textContent).toContain('Big blind against a button open');
    expect(screen.getByTestId('lookup-answer').textContent).toBe('AA: 3-bet 100%');
  });

  it('gives no answer for a spot the tables do not cover, until the player looks further', () => {
    const start = look(6, 0, { type: 'call', amount: 300 }, fold, fold);
    renderWithApp(<PreflopLookup pack={STARTER_PACK} start={start} />);
    expect(screen.getByTestId('no-table')).toBeTruthy();
    expect(screen.queryByTestId('lookup-answer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'CO' }));
    expect(screen.getByTestId('lookup-answer').textContent).toBe('AJo: Open 100%');
  });

  it("opens at the bot table on the player's own hand and leaves the hand alone", async () => {
    await useGame.getState().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    renderWithApp(<App />, '/play/table');
    const before = useGame.getState().hand!;
    const expected = lookupForHand(STARTER_PACK, playerView(before, 0))!;
    fireEvent.click(await screen.findByRole('button', { name: 'Open the preflop table' }));
    const popup = within(screen.getByRole('dialog', { name: 'Preflop table' }));
    const mine = popup.getByRole('button', { name: new RegExp(`^${expected.hand}: `) });
    expect(mine.getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(popup.getByRole('button', { name: /^AA:/ }), { key: 'f' });
    expect(useGame.getState().hand).toBe(before);
    fireEvent.click(popup.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
