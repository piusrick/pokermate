import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { applyAction, arrangeDeck, createHand, parseCards, playerView } from '@pokermate/engine';
import type { HandState } from '@pokermate/engine';
import type { Action, Card } from '@pokermate/shared';
import { inlineCalcRunner, setCalcRunner, workerCalcRunner } from '../drills/equityCalc';
import { defaultSetup } from '../game/setup';
import { useGame } from '../game/store';
import { freshGame, renderWithApp } from '../test-utils';
import { calcRequest, handCalc, neededToCall } from './handCalc';
import { TableCalculator } from './TableCalculator';

/** Three-handed, the hero on the button and first to act. */
function deal(villain: string): HandState {
  const config = {
    tableSize: 3,
    buttonSeat: 0,
    smallBlind: 150,
    bigBlind: 300,
    seats: [0, 1, 2].map((seat) => ({ seat, name: `p${seat}`, isHero: seat === 0, stack: 30_000 })),
  };
  const holes = {
    0: parseCards('Ah Ad') as Card[],
    1: parseCards(villain) as Card[],
  };
  return createHand(config, { deck: arrangeDeck(config, holes, parseCards('Kd 7s 2c')) });
}
const play = (s: HandState, ...actions: Action[]) =>
  actions.reduce((h, a) => {
    const r = applyAction(h, a);
    if (!r.ok) throw new Error(r.error.message);
    return r.state;
  }, s);
const styles = { 1: 'tag', 2: 'regular' };
const toFlop: Action[] = [
  { type: 'raise', to: 900 },
  { type: 'call', amount: 750 },
  { type: 'fold' },
];

describe('calculator at the table', () => {
  beforeEach(() => {
    freshGame();
    setCalcRunner(inlineCalcRunner);
  });
  afterEach(() => {
    cleanup();
    setCalcRunner(workerCalcRunner);
  });

  it("works from the player's cards, the board and likely ranges, never the real hidden cards", () => {
    const read = (villain: string) =>
      handCalc(playerView(play(deal(villain), ...toFlop), 0), styles)!;
    const a = read('Ks Kh');
    expect(a.hero).toEqual(parseCards('Ah Ad'));
    expect(a.opponents.map((o) => o.seat)).toEqual([1]);
    expect(a.opponents[0]!.combos.length).toBeGreaterThan(1);
    // Two different hidden hands, the same picture.
    expect(read('3c 4c')).toEqual(a);
    const flop = playerView(play(deal('Ks Kh'), ...toFlop), 0);
    expect(calcRequest(a, a.defaults, flop.board).board).toEqual(parseCards('Kd 7s 2c'));
  });

  it('counts only players already in before the flop, and says what a call needs', () => {
    const first = playerView(deal('Ks Kh'), 0);
    // Nobody is in yet: the big blind stands in.
    expect(handCalc(first, styles)!.defaults).toEqual([2]);
    // 300 to win the 450 already there.
    expect(neededToCall(first)).toBeCloseTo(300 / 750);
    const folded = play(deal('Ks Kh'), { type: 'fold' });
    expect(handCalc(playerView(folded, 0), styles)).toBeNull();
  });

  it('fills itself in, follows the hand and keeps typed keys from the table', async () => {
    await useGame.getState().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    const session = useGame.getState().session!;
    useGame.setState({
      hand: play(deal('Ks Kh'), ...toFlop),
      session: { ...session, botProfiles: styles },
    });
    const close = vi.fn();
    const key = vi.fn();
    window.addEventListener('keydown', key);
    renderWithApp(<TableCalculator onClose={close} />, '/play/table');
    expect(screen.getByRole('img', { name: 'A♥' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'K♦' })).toBeTruthy();
    await vi.waitFor(() =>
      expect(
        parseFloat(screen.getByTestId('table-equity').textContent!.replace(/^\D+/, '')),
      ).toBeGreaterThan(60),
    );
    fireEvent.click(screen.getByRole('button', { name: 'By hand' }));
    const mine = screen.getByRole<HTMLInputElement>('textbox', { name: 'Player 1' });
    expect(mine.value).toBe('Ah Ad');
    fireEvent.keyDown(mine, { key: 'Enter' });
    expect(key).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalled();
    window.removeEventListener('keydown', key);
  });
});
