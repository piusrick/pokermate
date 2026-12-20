import type { Action, HandHistory } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  handHistory,
  timeoutAction,
  type HandConfig,
} from '@pokermate/engine';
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

/** Play the actions in order, then check or fold everyone to the end of the hand. */
export function play(
  actions: Action[],
  holes: Record<number, string> = {},
  board = '',
): HandHistory {
  const config: HandConfig = {
    tableSize: 6,
    buttonSeat: BTN,
    smallBlind: 150,
    bigBlind: 300,
    seats: Array.from({ length: 6 }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: false,
      stack: 30_000,
    })),
  };
  let s = createHand(config, { deck: stackDeck(config, holes, board) });
  for (const a of actions) {
    const res = applyAction(s, a);
    if (!res.ok) throw new Error(`${JSON.stringify(a)}: ${res.error.message}`);
    s = res.state;
  }
  while (s.status === 'betting') {
    const res = applyAction(s, timeoutAction(s));
    if (!res.ok) throw new Error(res.error.message);
    s = res.state;
  }
  return handHistory(s);
}
