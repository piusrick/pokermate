import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { parseCards, positions } from '@pokermate/engine';
import type { Card } from '@pokermate/shared';
import { db } from '../db/database';
import { freshGame, playHands, renderWithApp } from '../test-utils';
import { SpotAnalyser } from '../screens/SpotAnalyser';
import { heroAdvice } from '../coach/advice';
import { buildSpot, importHand, positionsFor } from './spot';

const hero = parseCards('Ah Qd') as [Card, Card];

/** Open a card field's picker (once) and type into its text box. */
function typeCards(field: 'Your cards' | 'Board', value: string) {
  if (!screen.queryByRole('textbox', { name: field }))
    fireEvent.click(screen.getByRole('button', { name: `Pick ${field}` }));
  fireEvent.change(screen.getByRole('textbox', { name: field }), { target: { value } });
}

const blank = {
  tableSize: 6 as const,
  heroPosition: 'BTN' as const,
  board: [] as Card[],
  stackBb: 100,
  style: 'regular',
};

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
    typeCards('Your cards', 'Ah Qd');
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
    expect(screen.getByRole('status').textContent).toMatch(/Pick the 3 flop cards/);
    typeCards('Board', 'kd 7s 2c');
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
    typeCards('Your cards', 'Ah Qd');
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
    // It opens empty: no example cards, no error, and nothing to act on yet.
    expect(screen.getAllByRole('img', { name: 'No card yet' })).toHaveLength(7);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/Start by picking your two cards/)).toBeTruthy();
    typeCards('Your cards', 'Ah');
    expect(screen.getByRole('alert').textContent).toBe('Pick your two cards.');
    typeCards('Your cards', 'Ah Qd');
    typeCards('Board', 'Ah 7s 2c');
    expect(screen.getByRole('alert').textContent).toMatch(/both your hand and the board/);
    typeCards('Board', 'Kd 7s');
    expect(screen.getByRole('alert').textContent).toMatch(/0, 3, 4 or 5/);
    expect(screen.queryByTestId('spot-next')).toBeNull();
  });

  it('shows cards as pictures, and says which stage the hand and the advice are at', () => {
    renderWithApp(<SpotAnalyser />, '/drills/spot');
    fireEvent.click(screen.getByRole('button', { name: 'BTN' }));
    typeCards('Your cards', 'Th 7d');
    typeCards('Board', '7s 7h 7c');
    const slots = (id: string) => within(screen.getByTestId(`slots-${id}`));
    expect(slots('hero').getByRole('img', { name: '10♥' })).toBeTruthy();
    expect(slots('flop').getAllByRole('img', { name: /^7/ })).toHaveLength(3);
    expect(slots('turn').getByRole('img', { name: 'No card yet' })).toBeTruthy();

    const next = () => within(screen.getByTestId('spot-next'));
    const stage = () =>
      screen.getByTestId('stage-bar').querySelector('[aria-current]')!.textContent;
    const coach = within(screen.getByTestId('spot-coach'));
    // Three callers, then you, still before the flop: the three sevens do not count yet.
    for (let i = 0; i < 3; i++) fireEvent.click(next().getByRole('button', { name: /^Call/ }));
    expect(stage()).toBe('Now: Before the flop');
    expect(slots('flop').getByText('Not dealt yet')).toBeTruthy();
    expect(screen.getByTestId('board-ahead').textContent).toMatch(/not counted yet/);
    expect(coach.getByTestId('advice-stage').textContent).toMatch(/Before the flop/);
    expect(coach.getByTestId('coach-suggestion').textContent).toBe('Fold');

    // You call, the small blind folds and the big blind checks: now it is the flop.
    fireEvent.click(next().getByRole('button', { name: /^Call/ }));
    fireEvent.click(next().getByRole('button', { name: 'Fold' }));
    fireEvent.click(next().getByRole('button', { name: 'Check' }));
    expect(stage()).toBe('Now: Flop');
    expect(slots('flop').queryByText('Not dealt yet')).toBeNull();
    expect(screen.queryByTestId('board-ahead')).toBeNull();
    for (let i = 0; i < 4; i++) fireEvent.click(next().getByRole('button', { name: 'Check' }));
    expect(coach.getByTestId('advice-stage').textContent).toMatch(/Flop/);
    expect(coach.getByTestId('coach-suggestion').textContent).toMatch(/^Bet/);
    expect(within(screen.getByTestId('log-preflop')).getByText('UTG calls 300')).toBeTruthy();
    expect(within(screen.getByTestId('log-flop')).getByText('BB checks')).toBeTruthy();
  });

  it('analyses a hand from History: real seats and stacks, own cards only, at each decision', async () => {
    await playHands(3);
    const hands = await db().hands.toArray();
    const h = hands.find((x) => x.actions.some((a) => a.seat === x.heroSeat))!;
    const from = importHand(h)!;
    const all = buildSpot(
      { ...blank, heroCards: from.heroCards, board: from.board, table: from.table },
      from.actions,
    );
    expect(all.actions).toHaveLength(h.actions.length);
    expect(positions(all.hand)[0]).toBe(h.heroPosition);
    for (const before of from.decisions) {
      const at = buildSpot(
        { ...blank, heroCards: from.heroCards, board: from.board, table: from.table },
        from.actions.slice(0, before),
      );
      expect(at.hand.toAct).toBe(0);
    }
    renderWithApp(<SpotAnalyser />, `/drills/spot?hand=${h.id}`);
    const mine = within(await screen.findByTestId('spot-decisions')).getAllByRole('button');
    expect(mine).toHaveLength(from.decisions.length);
    expect(mine.at(-1)!.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('coach-suggestion').textContent).toBeTruthy();
  });

  it('a room hand from another seat is turned so the player sits in the hero seat', async () => {
    await playHands(1);
    const h = (await db().hands.toArray())[0]!;
    const n = h.tableSize;
    const move = (seat: number) => (seat + 2) % n;
    const moved = {
      ...h,
      heroSeat: move(h.heroSeat),
      buttonSeat: move(h.buttonSeat),
      seats: h.seats.map((s) => ({ ...s, seat: move(s.seat) })),
      posts: h.posts.map((p) => ({ ...p, seat: move(p.seat) })),
      actions: h.actions.map((a) => ({ ...a, seat: move(a.seat) })),
      holeCards: { [move(h.heroSeat)]: h.holeCards[h.heroSeat]! },
    };
    const a = importHand(h)!;
    const b = importHand(moved)!;
    expect(b.table.buttonSeat).toBe(a.table.buttonSeat);
    expect(b.decisions).toEqual(a.decisions);
    expect(new Map(b.table.seats.map((s) => [s.seat, s.stack]))).toEqual(
      new Map(a.table.seats.map((s) => [s.seat, s.stack])),
    );
  });
});
