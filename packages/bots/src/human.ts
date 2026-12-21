import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView, Rng } from '@pokermate/engine';
import traitsJson from '../../../data/bots/human.json';
import { uniform } from './decide';
import type { BotProfile, Difficulty } from './types';

/** How bots behave like people (data/bots/human.json). */
export type HumanTraits = typeof traitsJson;
export const HUMAN: HumanTraits = traitsJson;

/**
 * A bot's state of mind for one decision. `tilt` (0 to 1) loosens its play after a big loss;
 * `slip` makes this one decision a little careless (a mistake).
 */
export interface Mood {
  tilt: number;
  slip: boolean;
}

export const CALM: Mood = { tilt: 0, slip: false };

const cap = (x: number) => Math.min(1, x);

/** The profile this bot plays with right now, given its mood. A calm bot plays its profile as written. */
export function applyMood(
  profile: BotProfile,
  mood: Mood,
  traits: HumanTraits = HUMAN,
): BotProfile {
  if (mood.tilt <= 0 && !mood.slip) return profile;
  const t = Math.min(1, Math.max(0, mood.tilt)) * traits.tilt.loosen;
  const pre = profile.preflop;
  const post = profile.postflop;
  const open = Object.fromEntries(
    Object.entries(pre.open).map(([k, v]) => [k, cap(v * (1 + t))]),
  ) as BotProfile['preflop']['open'];
  let callFactor = post.callFactor * (1 - t * 0.4);
  let jitter = pre.jitter;
  if (mood.slip) {
    callFactor *= traits.mistakes.callLoosen;
    jitter += traits.mistakes.preflopSlip;
  }
  return {
    ...profile,
    preflop: {
      ...pre,
      open,
      jitter,
      vsRaise: {
        threeBet: cap(pre.vsRaise.threeBet * (1 + t / 2)),
        call: cap(pre.vsRaise.call * (1 + t)),
        bigBlindCall: cap(pre.vsRaise.bigBlindCall * (1 + t)),
      },
      vsThreeBet: { ...pre.vsThreeBet, call: cap(pre.vsThreeBet.call * (1 + t)) },
    },
    postflop: {
      ...post,
      callFactor,
      bluff: cap(post.bluff + t * 0.2),
      bluffRaise: cap(post.bluffRaise + t * 0.1),
    },
  };
}

/** Whether this decision is a slip, from a number in [0, 1) and the table difficulty. */
export function isSlip(u: number, difficulty: Difficulty, traits: HumanTraits = HUMAN): boolean {
  return u < traits.mistakes.chance[difficulty];
}

/** Hands of tilt left after a hand: a big loss starts tilt, otherwise it wears off by one hand. */
export function tiltAfterHand(
  handsLeft: number,
  netChips: number,
  bigBlind: number,
  traits: HumanTraits = HUMAN,
): number {
  if (netChips <= -traits.tilt.lossBb * bigBlind) return traits.tilt.hands;
  return Math.max(0, handsLeft - 1);
}

/** How strongly a style tilts (0 to 1). */
export function tiltFor(profileId: string, handsLeft: number, traits: HumanTraits = HUMAN): number {
  if (handsLeft <= 0) return 0;
  return (traits.tilt.byStyle as Record<string, number>)[profileId] ?? 0.5;
}

export type Thought = 'quick' | 'normal' | 'hard';

/** How hard a decision is: easy folds and checks are quick; all-ins, raises and big calls are hard. */
export function thoughtFor(
  action: Action,
  legal: LegalActions,
  view: PlayerView,
  traits: HumanTraits = HUMAN,
): Thought {
  const stack = view.players.find((p) => p.seat === view.seat)?.stack ?? 0;
  if (action.type === 'allIn' || action.type === 'raise') return 'hard';
  if (action.type === 'call' && action.amount >= stack * traits.thinking.bigCallShare)
    return 'hard';
  if (action.type === 'check' || (action.type === 'fold' && legal.toCall <= view.bigBlind))
    return 'quick';
  return 'normal';
}

/**
 * How long a bot "thinks" before acting, in milliseconds, around the table's chosen bot speed.
 * At the fastest speed (0 ms) bots never wait. Sometimes a bot takes much longer (`tank`).
 */
export function thinkingTime(
  thought: Thought,
  baseMs: number,
  rng: Rng,
  traits: HumanTraits = HUMAN,
): { ms: number; tank: boolean } {
  if (baseMs <= 0) return { ms: 0, tank: false };
  const th = traits.thinking;
  const spread = 1 + (uniform(rng) * 2 - 1) * th.spread;
  const tank = thought !== 'quick' && uniform(rng) < th.tankChance;
  const ms = baseMs * th[thought] * spread * (tank ? th.tank : 1);
  return { ms: Math.round(Math.min(th.maxMs, Math.max(0, ms))), tank };
}
