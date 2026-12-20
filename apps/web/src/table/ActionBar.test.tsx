import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import {
  applyAction,
  createHand,
  legalActions,
  playerView,
  type HandState,
} from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import { ActionBar } from './ActionBar';
import type { SessionRecord } from '../db/database';
import { defaultSetup } from '../game/setup';
import { useGame } from '../game/store';
import { formatAmount } from './format';
import { renderWithApp } from '../test-utils';

const seats = (n: number, stack = 10_000) =>
  Array.from({ length: n }, (_, i) => ({ seat: i, name: `p${i}`, isHero: i === 0, stack }));

/** 3-handed, button seat 2: seat 0 is SB, seat 1 BB, seat 2 acts first preflop. */
function hand(stack = 10_000): HandState {
  return createHand(
    { tableSize: 3, buttonSeat: 2, seats: seats(3, stack) },
    { seed: '0123456789abcdef0123456789abcdef' },
  );
}

function step(state: HandState, action: Action): HandState {
  const r = applyAction(state, action);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}

function show(state: HandState, onAct = vi.fn()) {
  const seat = state.toAct!;
  renderWithApp(
    <ActionBar view={playerView(state, seat)} legal={legalActions(state)!} onAct={onAct} />,
  );
  return onAct;
}

const presetLabels = () =>
  screen
    .getAllByRole('button')
    .filter(
      (b) =>
        b.hasAttribute('aria-keyshortcuts') && /^[1-5]$/.test(b.getAttribute('aria-keyshortcuts')!),
    )
    .map((b) => b.textContent!.slice(1));

describe('action bar', () => {
  afterEach(cleanup);

  it('shows Fold, Check/Call and Bet/Raise with the right labels for the situation', () => {
    // Facing the big blind preflop: Fold, Call 1bb, Raise.
    let s = hand();
    show(s);
    expect(screen.getByRole('button', { name: 'Fold' })).toHaveProperty('disabled', false);
    expect(screen.getByRole('button', { name: 'Call 100' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Raise' })).toBeTruthy();
    cleanup();

    // Big blind after everyone limps: Check, Raise, and Fold is greyed out.
    s = step(step(s, { type: 'call', amount: 100 }), { type: 'call', amount: 50 });
    show(s);
    expect(screen.getByRole('button', { name: 'Check' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fold' })).toHaveProperty('disabled', true);
    cleanup();

    // First to act on the flop: Check and Bet.
    s = step(s, { type: 'check' });
    show(s);
    expect(screen.getByRole('button', { name: 'Check' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bet' })).toBeTruthy();
  });

  it('preflop presets are 2x, 2.5x, 3x, 4x and all-in; postflop presets are 1/3, 1/2, 2/3, pot and all-in', () => {
    let s = hand();
    show(s);
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    expect(presetLabels()).toEqual(['2x', '2.5x', '3x', '4x', 'All-in']);
    cleanup();

    s = step(step(step(s, { type: 'call', amount: 100 }), { type: 'call', amount: 50 }), {
      type: 'check',
    });
    show(s);
    fireEvent.click(screen.getByRole('button', { name: 'Bet' }));
    expect(presetLabels()).toEqual(['1/3', '1/2', '2/3', 'Pot', 'All-in']);
    // Pot is 300, so a half-pot bet is 150.
    fireEvent.click(screen.getByRole('button', { name: /1\/2/ }));
    expect(screen.getByRole('button', { name: 'Bet 150' })).toBeTruthy();
  });

  it('preset and slider amounts are clamped to the legal minimum and maximum', () => {
    // 300-chip stacks: 4x (400) is more than the stack, so it becomes all-in for 300.
    const s = hand(300);
    const onAct = show(s);
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    fireEvent.click(screen.getByRole('button', { name: /4x/ }));
    expect(screen.getByRole('button', { name: 'All-in 300' })).toBeTruthy();
    // The slider cannot go below the minimum raise (200).
    fireEvent.change(screen.getByRole('slider'), { target: { value: '50' } });
    expect(screen.getByRole('button', { name: 'Raise to 200' })).toBeTruthy();
    // Typing too much is capped at the stack.
    const box = screen.getByRole('spinbutton', { name: 'Amount' });
    fireEvent.change(box, { target: { value: '9900' } });
    fireEvent.click(screen.getByRole('button', { name: 'All-in 300' }));
    expect(onAct).toHaveBeenCalledWith({ type: 'allIn', to: 300 });
  });

  it('keyboard: F folds, C checks or calls, R opens raise, number keys pick presets, Enter confirms', () => {
    const s = hand();
    let onAct = show(s);
    fireEvent.keyDown(window, { key: 'f' });
    expect(onAct).toHaveBeenLastCalledWith({ type: 'fold' });
    fireEvent.keyDown(window, { key: 'C' });
    expect(onAct).toHaveBeenLastCalledWith({ type: 'call', amount: 100 });
    cleanup();

    onAct = show(s);
    fireEvent.keyDown(window, { key: 'r' });
    expect(screen.getByRole('slider')).toBeTruthy();
    fireEvent.keyDown(window, { key: '3' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onAct).toHaveBeenLastCalledWith({ type: 'raise', to: 300 });
  });

  it('amounts display as chips by default, or in big blinds (250 chips = 2.5bb) when chosen', () => {
    expect(formatAmount(30_000, 300, 'chips', 'en')).toBe('30,000');
    expect(formatAmount(-1_250, 300, 'chips', 'en')).toBe('-1,250');
    expect(formatAmount(250, 100, 'bb', 'en')).toBe('2.5bb');
    let s = hand();
    s = step(s, { type: 'raise', to: 250 });
    show(s);
    expect(screen.getByRole('button', { name: 'Call 200' })).toBeTruthy(); // SB has 50 in already
    cleanup();

    useGame.setState({
      session: { setup: { ...defaultSetup(), amountDisplay: 'bb' } } as SessionRecord,
    });
    show(s);
    expect(screen.getByRole('button', { name: 'Call 2bb' })).toBeTruthy();
    useGame.getState().reset();
  });
});
