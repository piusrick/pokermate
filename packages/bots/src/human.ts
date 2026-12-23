import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView, Rng } from '@pokermate/engine';
import traitsJson from '../../../data/bots/human.json';
import { uniform } from './decide';
import type { BotProfile, Difficulty } from './types';

/** How bots behave like people (data/bots/human.json). */
export type HumanTraits = typeof traitsJson;
export const HUMAN: HumanTraits = traitsJson;

/** How well a bot is playing today: drawn once per session, hidden from the player. */
export type Form = 'off' | 'normal' | 'sharp';

/**
 * A bot's state of mind for one decision. `tilt` (0 to 1) loosens its play after a big loss;
 * `slip` makes this one decision a little careless (a mistake); `form` is how well it plays today;
 * `confidence` (0 to 1) makes it more aggressive after a winning run.
 */
export interface Mood {
  tilt: number;
  slip: boolean;
  form?: Form;
  confidence?: number;
}

export const CALM: Mood = { tilt: 0, slip: false };

const cap = (x: number) => Math.min(1, x);
const unit = (x: number) => Math.min(1, Math.max(0, x));

/** An off day: enters pots passively, calls too much, misses value. A sharp day: the opposite. */
function applyForm(profile: BotProfile, form: Form, traits: HumanTraits): BotProfile {
  if (form === 'normal') return profile;
  const pre = profile.preflop;
  const post = profile.postflop;
  const f = traits.form[form];
  const { off, sharp } = traits.form;
  const isOff = form === 'off';
  return {
    ...profile,
    preflop: {
      ...pre,
      limp: isOff ? cap(pre.limp + off.limp) : pre.limp,
      vsRaise: {
        threeBet: cap(pre.vsRaise.threeBet * f.threeBet),
        call: isOff ? cap(pre.vsRaise.call + off.looseCall) : pre.vsRaise.call,
        bigBlindCall: isOff
          ? cap(pre.vsRaise.bigBlindCall + off.looseCall)
          : pre.vsRaise.bigBlindCall,
      },
    },
    postflop: {
      ...post,
      cbet: cap(post.cbet * f.cbet),
      valueBet: unit(post.valueBet + f.valueBet),
      callFactor: isOff
        ? post.callFactor * off.callFactor
        : post.callFactor + (1 - post.callFactor) * sharp.callTowardsFair,
    },
  };
}

/** A confident bot raises, bets and bluffs more. Unlike tilt, it does not call more loosely. */
function applyConfidence(profile: BotProfile, confidence: number, traits: HumanTraits): BotProfile {
  if (confidence <= 0) return profile;
  const c = unit(confidence);
  const up = 1 + c * traits.confidence.lift;
  const pre = profile.preflop;
  const post = profile.postflop;
  return {
    ...profile,
    preflop: {
      ...pre,
      open: Object.fromEntries(
        Object.entries(pre.open).map(([k, v]) => [k, cap(v * up)]),
      ) as BotProfile['preflop']['open'],
      isoRaise: cap(pre.isoRaise * up),
      vsRaise: { ...pre.vsRaise, threeBet: cap(pre.vsRaise.threeBet * up) },
    },
    postflop: {
      ...post,
      cbet: cap(post.cbet * up),
      bluff: cap(post.bluff + c * traits.confidence.bluff),
      bluffRaise: cap(post.bluffRaise + (c * traits.confidence.bluff) / 2),
    },
  };
}

/** The profile this bot plays with right now, given its mood. A calm bot plays its profile as written. */
export function applyMood(base: BotProfile, mood: Mood, traits: HumanTraits = HUMAN): BotProfile {
  const profile = applyConfidence(
    applyForm(base, mood.form ?? 'normal', traits),
    mood.confidence ?? 0,
    traits,
  );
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

/** Whether this decision is a slip, from a number in [0, 1), the table difficulty and form today. */
export function isSlip(
  u: number,
  difficulty: Difficulty,
  form: Form = 'normal',
  traits: HumanTraits = HUMAN,
): boolean {
  const factor = form === 'normal' ? 1 : traits.form[form].slip;
  return u < traits.mistakes.chance[difficulty] * factor;
}

/** Draw a bot's form for the session. It never affects the cards. */
export function drawForm(rng: Rng, traits: HumanTraits = HUMAN): Form {
  const u = uniform(rng);
  const { off, sharp } = traits.form.chance;
  return u < off ? 'off' : u < off + sharp ? 'sharp' : 'normal';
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

/** A bot's winning run: pots won in a row, and hands of confidence left. */
export interface Wins {
  streak: number;
  handsLeft: number;
}

export const NO_WINS: Wins = { streak: 0, handsLeft: 0 };

/**
 * The winning run after a hand. Each pot of `winBb` or more adds to it, and `run` in a row starts
 * (or renews) confidence. Folding, losing a blind or a small steal leaves the run as it is; a bigger
 * loss ends the run; a loss big enough to start tilt also ends the confidence.
 */
export function winsAfterHand(
  wins: Wins,
  netChips: number,
  bigBlind: number,
  traits: HumanTraits = HUMAN,
): Wins {
  const c = traits.confidence;
  if (netChips <= -traits.tilt.lossBb * bigBlind) return NO_WINS;
  const handsLeft = Math.max(0, wins.handsLeft - 1);
  if (netChips < -c.endLossBb * bigBlind) return { streak: 0, handsLeft };
  if (netChips < c.winBb * bigBlind) return { ...wins, handsLeft };
  const streak = wins.streak + 1;
  return { streak, handsLeft: streak >= c.run ? c.hands : handsLeft };
}

/** How much a style's confidence lifts (0 to 1). */
export function confidenceFor(
  profileId: string,
  handsLeft: number,
  traits: HumanTraits = HUMAN,
): number {
  if (handsLeft <= 0) return 0;
  return (traits.confidence.byStyle as Record<string, number>)[profileId] ?? 0.5;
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
