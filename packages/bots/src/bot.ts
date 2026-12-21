import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView, Rng } from '@pokermate/engine';
import { decidePostflop, decidePreflop } from './decide';
import { applyMood, type Mood } from './human';
import { applyDifficulty, getProfile } from './profiles';
import type { Bot, Difficulty } from './types';

/** A rule-based bot for a profile and difficulty. It sees only its PlayerView. */
export function createBot(
  profileId: string,
  difficulty: Difficulty = 'medium',
  id = profileId,
): Bot {
  const profile = applyDifficulty(getProfile(profileId), difficulty);
  return {
    id,
    profile,
    decide(view: PlayerView, legal: LegalActions, rng: Rng, mood?: Mood): Action {
      const self = view.players.find((p) => p.seat === view.seat);
      if (!self?.holeCards) throw new Error('A bot must see its own hole cards');
      if (
        view.players.some(
          (p) => p.seat !== view.seat && p.holeCards !== null && view.status === 'betting',
        )
      ) {
        throw new Error("A bot must never see another player's hole cards");
      }
      const p = mood ? applyMood(profile, mood) : profile;
      return view.street === 'preflop'
        ? decidePreflop(view, legal, rng, p)
        : decidePostflop(view, legal, rng, p);
    },
  };
}
