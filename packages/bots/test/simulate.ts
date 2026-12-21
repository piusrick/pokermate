import {
  applyAction,
  createHand,
  legalActions,
  playerView,
  seededRng,
  generateSeed,
  type Rng,
} from '@pokermate/engine';
import { createBot } from '../src/index';
import type { Difficulty, Mood } from '../src/index';

export interface PreflopStats {
  hands: number;
  vpip: number; // percent
  pfr: number; // percent
}

/**
 * Play `hands` hands at a 6-max table, preflop only (that is all VPIP and PFR need).
 * Seat 0 is the profile under test; the other seats are a mix of profiles.
 */
export function measurePreflop(
  profileId: string,
  hands: number,
  seed: string,
  difficulty: Difficulty = 'medium',
  mood?: Mood,
): PreflopStats {
  const rng: Rng = seededRng(seed);
  const others = ['tag', 'lag', 'nit', 'station', 'maniac'];
  let vpip = 0;
  let pfr = 0;
  for (let h = 0; h < hands; h++) {
    const bots = [createBot(profileId, difficulty), ...others.map((id) => createBot(id))];
    const config = {
      tableSize: 6,
      buttonSeat: h % 6,
      seats: bots.map((_, seat) => ({ seat, name: `B${seat}`, isHero: false, stack: 10000 })),
    };
    let state = createHand(config, { seed: generateSeed(rng) });
    let voluntary = false;
    let raised = false;
    while (state.status === 'betting' && state.street === 'preflop') {
      const legal = legalActions(state)!;
      const action = bots[legal.seat]!.decide(
        playerView(state, legal.seat),
        legal,
        rng,
        legal.seat === 0 ? mood : undefined,
      );
      if (legal.seat === 0) {
        if (
          action.type === 'call' ||
          action.type === 'raise' ||
          action.type === 'bet' ||
          action.type === 'allIn'
        )
          voluntary = true;
        if (action.type === 'raise' || (action.type === 'allIn' && action.to > state.currentBet))
          raised = true;
      }
      const r = applyAction(state, action);
      if (!r.ok) throw new Error(`bot made an illegal move: ${r.error.message}`);
      state = r.state;
    }
    if (voluntary) vpip++;
    if (raised) pfr++;
  }
  return { hands, vpip: (vpip / hands) * 100, pfr: (pfr / hands) * 100 };
}
