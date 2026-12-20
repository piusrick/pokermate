import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  playerView,
  seededRng,
  type HandConfig,
  type PlayerView,
} from '@pokermate/engine';
import type { RangePack } from '@pokermate/trainer';
import starter from '../../../data/ranges/starter-6max-100bb.json';
import { stackDeck } from '../../engine/test/helpers';

// 6-max at 150/300, button seat 5: seat 0 SB, 1 BB, 2 UTG, 3 HJ, 4 CO, 5 BTN.
export const SB = 0;
export const BB = 1;
export const UTG = 2;
export const HJ = 3;
export const CO = 4;
export const BTN = 5;

export const f: Action = { type: 'fold' };
export const k: Action = { type: 'check' };
export const c = (amount: number): Action => ({ type: 'call', amount });
export const r = (to: number): Action => ({ type: 'raise', to });
export const b = (amount: number): Action => ({ type: 'bet', amount });

export const pack = starter as unknown as RangePack;
export const rng = () => seededRng('00000000000000000000000000000001');

/** Play the actions, then return `hero`'s view (it must be their turn). */
export function viewAfter(
  hero: number,
  actions: Action[],
  holes: Record<number, string> = {},
  board = '',
  stacks = 30_000,
): PlayerView {
  const config: HandConfig = {
    tableSize: 6,
    buttonSeat: BTN,
    smallBlind: 150,
    bigBlind: 300,
    seats: Array.from({ length: 6 }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === hero,
      stack: stacks,
    })),
  };
  let s = createHand(config, { deck: stackDeck(config, holes, board) });
  for (const a of actions) {
    const res = applyAction(s, a);
    if (!res.ok) throw new Error(`${JSON.stringify(a)}: ${res.error.message}`);
    s = res.state;
  }
  if (s.toAct !== hero) throw new Error(`Seat ${s.toAct} to act, not ${hero}`);
  return playerView(s, hero);
}
