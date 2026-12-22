import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { parseCards } from '@pokermate/engine';
import type { Card } from '@pokermate/shared';
import { freshGame, renderWithApp } from '../test-utils';
import { SpotAnalyser } from '../screens/SpotAnalyser';
import { heroAdvice } from '../coach/advice';
import { buildSpot, positionsFor } from './spot';

const hero = parseCards('Ah Qd') as [Card, Card];

describe('spot analyser', () => {
  beforeEach(() => {
    freshGame();
  });

  it('builds a hand from a position, cards, board and the action so far', () => {
    expect(positionsFor(6)).toEqual(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
    expect(positionsFor(2)).toHaveLength(2);
    const setup = {
      tableSize: 6 as const,
      heroPosition: 'CO' as const,
      heroCards: hero,
      board: [],
      stackBb: 100,
      style: 'regular',
    };
    const folds = buildSpot(setup, [{ type: 'fold' }, { type: 'fold' }]);
    expect(folds.hand.toAct).toBe(0);
    expect(folds.hand.players.find((p) => p.seat === 0)!.hole).toEqual(hero);
    const advice = heroAdvice(folds.hand, {
      1: 'regular',
      2: 'regular',
      3: 'regular',
      4: 'regular',
      5: 'regular',
    })!;
    expect(advice.action).toBe('raise');
    expect(advice.why.source).toBe('chart');
    // An action that no longer fits (here: hero cannot fold out of turn) is dropped with the rest.
    const extra = buildSpot(setup, [{ type: 'fold' }, { type: 'check' }, { type: 'fold' }]);
    expect(extra.actions).toEqual([{ type: 'fold' }]);
    // Betting that reaches the flop with no flop entered asks for the board.
    const toFlop = buildSpot(setup, [
      { type: 'fold' },
      { type: 'fold' },
      { type: 'raise', to: 750 },
      { type: 'fold' },
      { type: 'fold' },
      { type: 'call', amount: 450 },
    ]);
    expect(toFlop.needsBoard).toBe(true);
    const withFlop = buildSpot({ ...setup, board: parseCards('Kd 7s 2c') }, toFlop.actions);
    expect(withFlop.needsBoard).toBe(false);
    expect(withFlop.hand.board).toEqual(parseCards('Kd 7s 2c'));
  });

  it('enter cards, board, positions and action: the coach suggests and explains at your turn', () => {
    renderWithApp(<SpotAnalyser />, '/drills/spot');
    fireEvent.click(screen.getByRole('button', { name: 'CO' }));
    const next = () => screen.getByTestId('spot-next');
    expect(within(next()).getByText('UTG to act')).toBeTruthy();
    fireEvent.click(within(next()).getByRole('button', { name: 'Fold' }));
    fireEvent.click(within(next()).getByRole('button', { name: 'Fold' }));
    expect(within(next()).getByText('Your turn: the coach suggests a play')).toBeTruthy();
    const coach = screen.getByTestId('spot-coach');
    expect(within(coach).getByTestId('coach-suggestion').textContent).toMatch(/Raise/);
    expect(within(coach).getByTestId('coach-reason').textContent).not.toMatch(/coach\.|{{/);
    // Hero raises to 2.5bb; the button and small blind fold, the big blind calls.
    fireEvent.change(screen.getByLabelText(/Raise to, in bb/), { target: { value: '2.5' } });
    fireEvent.click(within(next()).getByRole('button', { name: 'Raise' }));
    fireEvent.click(within(next()).getByRole('button', { name: 'Fold' }));
    fireEvent.click(within(next()).getByRole('button', { name: 'Fold' }));
    fireEvent.click(within(next()).getByRole('button', { name: /^Call/ }));
    expect(screen.getByRole('status').textContent).toMatch(/enter the board/);
    fireEvent.change(screen.getByLabelText('Board (0, 3, 4 or 5 cards)'), {
      target: { value: 'kd 7s 2c' },
    });
    expect(within(next()).getByText('BB to act')).toBeTruthy();
    fireEvent.click(within(next()).getByRole('button', { name: 'Check' }));
    expect(within(coach).getByTestId('coach-reason').textContent!.length).toBeGreaterThan(10);
    const log = screen.getByTestId('spot-log').textContent!;
    expect(log).toContain('UTG folds');
    expect(log).toContain('You raise to 750');
    expect(log).toContain('BB checks');
    // Undo takes back the check; clear empties the action.
    fireEvent.click(screen.getByRole('button', { name: 'Undo last action' }));
    expect(within(next()).getByText('BB to act')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear the action' }));
    expect(within(next()).getByText('UTG to act')).toBeTruthy();
  });

  it("when the betting ends it never makes up other players' cards, a board or a winner", () => {
    renderWithApp(<SpotAnalyser />, '/drills/spot');
    fireEvent.click(screen.getByRole('button', { name: 'CO' }));
    const next = () => screen.getByTestId('spot-next');
    const tap = (name: string | RegExp) =>
      fireEvent.click(within(next()).getByRole('button', { name }));
    tap(/^Call/); // UTG limps
    tap(/^Call/); // HJ limps
    tap(/^Call/); // you limp
    tap(/^All-in/); // the button moves all-in
    for (let i = 0; i < 4; i++) tap('Fold');
    // The coach now weighs the all-in against the button's likely range.
    const coach = screen.getByTestId('spot-coach');
    expect(within(coach).getByTestId('coach-reason').textContent).toMatch(/all-in/);
    tap(/^Call/);
    expect(screen.queryByTestId('spot-next')).toBeNull();
    const log = screen.getByTestId('spot-log').textContent!;
    expect(log).toContain('You call');
    expect(log).not.toMatch(/Flop|shows|wins?\b/);
    expect(screen.getByText(/no winner is shown/)).toBeTruthy();
  });

  it('explains bad card input instead of crashing', () => {
    renderWithApp(<SpotAnalyser />, '/drills/spot');
    fireEvent.change(screen.getByRole('textbox', { name: 'Your cards' }), {
      target: { value: 'Ah' },
    });
    expect(screen.getByRole('alert').textContent).toBe('Enter your two cards, for example Ah Qd.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Your cards' }), {
      target: { value: 'Ah Qd' },
    });
    fireEvent.change(screen.getByLabelText('Board (0, 3, 4 or 5 cards)'), {
      target: { value: 'Ah 7s 2c' },
    });
    expect(screen.getByRole('alert').textContent).toMatch(/both your hand and the board/);
    fireEvent.change(screen.getByLabelText('Board (0, 3, 4 or 5 cards)'), {
      target: { value: 'Kd 7s' },
    });
    expect(screen.getByRole('alert').textContent).toMatch(/0, 3, 4 or 5/);
    expect(screen.queryByTestId('spot-next')).toBeNull();
  });
});
