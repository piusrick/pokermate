import { advise, type Advice } from '@pokermate/coach';
import { playerView, seededRng, type HandState } from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import type { RangePack } from '@pokermate/trainer';
import starter from '../../../../data/ranges/starter-6max-100bb.json';
import { HERO_SEAT } from '../game/setup';

/** The range pack the coach reads. The range editor (M4 part 2) lets the owner replace it. */
export const STARTER_PACK = starter as unknown as RangePack;

/** A 32-hex seed from any text (FNV-1a, four lanes), so the same decision always gets the same advice. */
function seedFrom(text: string): string {
  let out = '';
  for (let lane = 0; lane < 4; lane++) {
    let h = 0x811c9dc5 ^ lane;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return out;
}

/** The coach's suggestion for the hero's current decision, or null when it is not the hero's turn. */
export function heroAdvice(
  hand: HandState,
  botProfiles: Record<number, string>,
  pack: RangePack = STARTER_PACK,
): Advice | null {
  if (hand.status !== 'betting' || hand.toAct !== HERO_SEAT) return null;
  const rng = seededRng(seedFrom(`${hand.seed}:${hand.actions.length}`));
  return advise({ view: playerView(hand, HERO_SEAT), styles: botProfiles, pack, rng });
}

/** How advice is kept with a stored hand: "raise:750:chart" (action, amount, rule id). */
export function encodeAdvice(a: Advice): string {
  return `${a.action}:${a.amount ?? ''}:${a.why.ruleId}`;
}

export function decodeAdvice(s: string): { action: string; amount: number | null; ruleId: string } {
  const [action = '', amount = '', ruleId = ''] = s.split(':');
  return { action, amount: amount === '' ? null : Number(amount), ruleId };
}

/** What kind of action this is, for comparing with the coach: aggressive, passive or fold. */
function kind(type: string): 'fold' | 'passive' | 'aggressive' {
  if (type === 'fold') return 'fold';
  if (type === 'check' || type === 'call') return 'passive';
  return 'aggressive';
}

/**
 * How far the hero's action was from the coach's suggestion: 0 the same, 1 same kind but a
 * different size, 2 passive against aggressive, 3 folding against playing on (or the reverse).
 */
export function difference(advised: string, played: Action): number {
  const a = decodeAdvice(advised);
  const ka = kind(a.action);
  const kp = kind(played.type);
  if (ka === kp) {
    if (ka !== 'aggressive') return 0;
    const amount = played.type === 'bet' ? played.amount : 'to' in played ? played.to : 0;
    return a.amount === null || Math.abs(amount - a.amount) <= a.amount * 0.25 ? 0 : 1;
  }
  return ka === 'fold' || kp === 'fold' ? 3 : 2;
}

/** Total difference between the hero's actions and the coach's suggestions in one stored hand. */
export function handDifference(hand: {
  actions: readonly { seq: number; seat: number; action: Action }[];
  coachAdvice?: Record<number, string>;
  heroSeat: number;
}): { score: number; decisions: number } {
  let score = 0;
  let decisions = 0;
  for (const a of hand.actions) {
    const advised = a.seat === hand.heroSeat ? hand.coachAdvice?.[a.seq] : undefined;
    if (!advised) continue;
    const d = difference(advised, a.action);
    score += d;
    if (d > 0) decisions++;
  }
  return { score, decisions };
}
