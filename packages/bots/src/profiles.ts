import nit from '../../../data/bots/nit.json';
import tag from '../../../data/bots/tag.json';
import lag from '../../../data/bots/lag.json';
import station from '../../../data/bots/station.json';
import maniac from '../../../data/bots/maniac.json';
import regular from '../../../data/bots/regular.json';
import type { BotProfile, Difficulty } from './types';

/** Throws if a profile is malformed. */
export function validateProfile(raw: unknown): BotProfile {
  const p = raw as BotProfile;
  const frac = (v: unknown, name: string) => {
    if (typeof v !== 'number' || !(v >= 0 && v <= 1))
      throw new RangeError(`${p?.id}: ${name} must be 0 to 1`);
  };
  if (!p || typeof p.id !== 'string' || typeof p.nameKey !== 'string')
    throw new RangeError('Profile needs id and nameKey');
  for (const k of ['vpip', 'pfr'] as const) {
    const t = p.targets?.[k];
    if (!Array.isArray(t) || t.length !== 2 || !(t[0] <= t[1]))
      throw new RangeError(`${p.id}: bad ${k} target`);
  }
  const pre = p.preflop;
  for (const k of ['early', 'middle', 'late', 'smallBlind', 'headsUp'] as const)
    frac(pre.open[k], `open.${k}`);
  frac(pre.limp, 'limp');
  frac(pre.isoRaise, 'isoRaise');
  frac(pre.overLimp, 'overLimp');
  frac(pre.vsRaise.threeBet, 'vsRaise.threeBet');
  frac(pre.vsRaise.call, 'vsRaise.call');
  frac(pre.vsRaise.bigBlindCall, 'vsRaise.bigBlindCall');
  frac(pre.vsThreeBet.fourBet, 'vsThreeBet.fourBet');
  frac(pre.vsThreeBet.call, 'vsThreeBet.call');
  frac(pre.jitter, 'jitter');
  if (!(pre.openSize >= 2 && pre.openSize <= 6))
    throw new RangeError(`${p.id}: openSize must be 2 to 6`);
  const post = p.postflop;
  if (!Number.isInteger(post.samples) || post.samples < 50 || post.samples > 2000) {
    throw new RangeError(`${p.id}: samples must be 50 to 2,000`);
  }
  for (const k of ['valueBet', 'cbet', 'bluff', 'raiseEquity', 'bluffRaise'] as const)
    frac(post[k], k);
  if (!(post.callFactor > 0 && post.callFactor <= 3))
    throw new RangeError(`${p.id}: callFactor must be 0 to 3`);
  if (typeof post.stickyPairs !== 'boolean')
    throw new RangeError(`${p.id}: stickyPairs must be true or false`);
  if (
    !Array.isArray(post.betSizes) ||
    post.betSizes.length !== 2 ||
    !post.betSizes.every((x) => x > 0 && x <= 3)
  ) {
    throw new RangeError(`${p.id}: betSizes must be two pot fractions`);
  }
  return p;
}

export const PROFILES: Record<string, BotProfile> = Object.fromEntries(
  [nit, tag, lag, station, maniac, regular].map((raw) => {
    const p = validateProfile(raw);
    return [p.id, p];
  }),
);

export const PROFILE_IDS = ['nit', 'tag', 'lag', 'station', 'maniac', 'regular'] as const;
export type ProfileId = (typeof PROFILE_IDS)[number];

export function getProfile(id: string): BotProfile {
  const p = PROFILES[id];
  if (!p) throw new RangeError(`Unknown bot profile ${id}`);
  return p;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Difficulty (docs/SPEC.md): Easy exaggerates a profile's tendencies; Medium uses it as written;
 * Hard moves it halfway towards the range-based regular.
 */
export function applyDifficulty(profile: BotProfile, difficulty: Difficulty): BotProfile {
  const k = difficulty === 'easy' ? 1.5 : difficulty === 'hard' ? 0.5 : 1;
  if (k === 1) return profile;
  const base = getProfile('regular');
  const mix = (v: number, r: number) => clamp01(r + (v - r) * k);
  const pre = profile.preflop;
  const rp = base.preflop;
  const post = profile.postflop;
  const rq = base.postflop;
  return {
    ...profile,
    preflop: {
      ...pre,
      open: {
        early: mix(pre.open.early, rp.open.early),
        middle: mix(pre.open.middle, rp.open.middle),
        late: mix(pre.open.late, rp.open.late),
        smallBlind: mix(pre.open.smallBlind, rp.open.smallBlind),
        headsUp: mix(pre.open.headsUp, rp.open.headsUp),
      },
      limp: mix(pre.limp, rp.limp),
      isoRaise: mix(pre.isoRaise, rp.isoRaise),
      overLimp: mix(pre.overLimp, rp.overLimp),
      vsRaise: {
        threeBet: mix(pre.vsRaise.threeBet, rp.vsRaise.threeBet),
        call: mix(pre.vsRaise.call, rp.vsRaise.call),
        bigBlindCall: mix(pre.vsRaise.bigBlindCall, rp.vsRaise.bigBlindCall),
      },
      vsThreeBet: {
        fourBet: mix(pre.vsThreeBet.fourBet, rp.vsThreeBet.fourBet),
        call: mix(pre.vsThreeBet.call, rp.vsThreeBet.call),
      },
    },
    postflop: {
      ...post,
      valueBet: mix(post.valueBet, rq.valueBet),
      cbet: mix(post.cbet, rq.cbet),
      bluff: mix(post.bluff, rq.bluff),
      raiseEquity: mix(post.raiseEquity, rq.raiseEquity),
      bluffRaise: mix(post.bluffRaise, rq.bluffRaise),
      callFactor: Math.max(0.1, rq.callFactor + (post.callFactor - rq.callFactor) * k),
      stickyPairs: difficulty === 'hard' ? false : post.stickyPairs,
    },
  };
}
