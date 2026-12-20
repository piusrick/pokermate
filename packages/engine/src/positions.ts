import type { Position } from '@pokermate/shared';
import type { HandState } from './types';

/** Names for the seats that are not blinds, first to act first, indexed by how many there are. */
const NON_BLIND: Record<number, Position[]> = {
  1: ['BTN'],
  2: ['UTG', 'BTN'],
  3: ['UTG', 'CO', 'BTN'],
  4: ['UTG', 'HJ', 'CO', 'BTN'],
  5: ['UTG', 'LJ', 'HJ', 'CO', 'BTN'],
  6: ['UTG', 'UTG+1', 'LJ', 'HJ', 'CO', 'BTN'],
  7: ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'],
  8: ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN'],
};

/** Position name of every player dealt into the hand. Heads-up, the button is BTN and the other player BB. */
export function positions(
  state: Pick<HandState, 'buttonSeat' | 'sbSeat' | 'bbSeat'> & { players: { seat: number }[] },
): Record<number, Position> {
  const out: Record<number, Position> = {};
  const seats = state.players.map((p) => p.seat).sort((a, b) => a - b);
  if (seats.length === 2) {
    out[state.buttonSeat] = 'BTN';
    out[state.bbSeat] = 'BB';
    return out;
  }
  out[state.sbSeat] = 'SB';
  out[state.bbSeat] = 'BB';
  // Clockwise from the seat after the big blind up to the button.
  const start = seats.indexOf(state.bbSeat);
  const rest: number[] = [];
  for (let i = 1; i < seats.length; i++) {
    const seat = seats[(start + i) % seats.length]!;
    if (seat === state.sbSeat) break;
    rest.push(seat);
  }
  const names = NON_BLIND[rest.length] ?? [];
  rest.forEach((seat, i) => {
    out[seat] = names[i]!;
  });
  return out;
}
