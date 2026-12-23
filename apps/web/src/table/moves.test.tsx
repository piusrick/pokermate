import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { applyAction, createHand, playerView, type HandState } from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import { renderWithApp } from '../test-utils';
import { boardDelay, dealDelays, tableMoves } from './moves';
import { TableView } from './TableView';

// 3-handed, button 2: seat 2 acts first, seat 0 (the hero) is the small blind.
const start = (stack = 30_000) =>
  createHand(
    {
      tableSize: 3,
      buttonSeat: 2,
      seats: [0, 1, 2].map((seat) => ({ seat, name: `p${seat}`, isHero: seat === 0, stack })),
      smallBlind: 150,
      bigBlind: 300,
    },
    { seed: '0123456789abcdef0123456789abcdef' },
  );
const play = (hand: HandState, ...actions: Action[]) =>
  actions.reduce((h, a) => {
    const r = applyAction(h, a);
    if (!r.ok) throw new Error(r.error.message);
    return r.state;
  }, hand);
const view = (h: HandState) => playerView(h, 0);
const show = (h: HandState, live: boolean) =>
  renderWithApp(
    <TableView
      view={view(h)}
      tableSize={3}
      botProfiles={{}}
      thinking={false}
      dealer={{ line: 'Hello' }}
      live={live}
    />,
  );

describe('table movements', () => {
  afterEach(cleanup);

  it('cards leave the dealer one at a time from the small blind, all within half a second', () => {
    const d = dealDelays(view(start()));
    expect(d[0]![0]).toBe(0);
    expect(d[1]![0]).toBeGreaterThan(d[0]![0]);
    expect(d[0]![1]).toBeGreaterThan(d[2]![0]);
    const full = createHand(
      {
        tableSize: 10,
        buttonSeat: 0,
        seats: Array.from({ length: 10 }, (_, seat) => ({
          seat,
          name: `p${seat}`,
          isHero: seat === 0,
          stack: 30_000,
        })),
      },
      { seed: '0123456789abcdef0123456789abcdef' },
    );
    expect(Math.max(...Object.values(dealDelays(view(full))).flat())).toBeLessThanOrEqual(500);
  });

  it('a fold throws the cards in; bets go to the pot only when the betting round closes', () => {
    const folded = play(start(), { type: 'fold' });
    expect(tableMoves(view(folded))).toEqual({ muck: 2, collect: [], pay: [] });
    const flop = play(folded, { type: 'call', amount: 150 }, { type: 'check' });
    expect(flop.street).toBe('flop');
    expect(tableMoves(view(flop))).toEqual({ muck: null, collect: [0, 1], pay: [] });
    // A check round moves no chips.
    const turn = play(flop, { type: 'check' }, { type: 'check' });
    expect(tableMoves(view(turn)).collect).toEqual([]);
  });

  it('the pot goes to the winner at the end of the hand', () => {
    const done = play(start(), { type: 'fold' }, { type: 'fold' });
    expect(done.status).toBe('complete');
    expect(tableMoves(view(done))).toEqual({ muck: 0, collect: [0, 1], pay: [1] });
  });

  it('after an all-in the remaining board cards come out one after another', () => {
    const done = play(
      start(3000),
      { type: 'fold' },
      { type: 'allIn', to: 3000 },
      { type: 'call', amount: 2700 },
    );
    expect(done.status).toBe('complete');
    expect([0, 1, 2, 3, 4].map((i) => boardDelay(view(done), i))).toEqual([0, 90, 180, 270, 360]);
    const flop = play(start(), { type: 'fold' }, { type: 'call', amount: 150 }, { type: 'check' });
    expect([0, 1, 2].map((i) => boardDelay(view(flop), i))).toEqual([0, 90, 180]);
  });

  it('the dealer is seated, and a new hand is dealt out, without showing hidden cards', () => {
    const { container } = show(start(), true);
    expect(screen.getByTestId('dealer-portrait').getAttribute('alt')).toBe('');
    expect(screen.getByRole('status').textContent).toBe('Hello');
    expect(container.querySelectorAll('.animate-fly')).toHaveLength(6);
    expect(container.querySelectorAll('[data-card]')).toHaveLength(2);
  });

  it('coming back to a hand in progress does not deal it again; the replayer moves nothing', () => {
    const folded = play(start(), { type: 'fold' });
    // A bot acted before the table opened: still dealt out, to those who have cards.
    expect(show(folded, true).container.querySelectorAll('.animate-fly')).toHaveLength(4);
    cleanup();
    const { container } = show(play(folded, { type: 'fold' }), true);
    expect(container.querySelector('.animate-fly')).toBeNull();
    expect(screen.getByTestId('move-muck').getAttribute('aria-hidden')).toBe('true');
    cleanup();
    const replay = show(play(folded, { type: 'fold' }), false);
    expect(replay.container.querySelector('[data-testid^="move-"], .animate-bet')).toBeNull();
  });
});
