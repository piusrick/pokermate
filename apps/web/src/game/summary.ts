import type { HandHistory, Position } from '@pokermate/shared';

export interface StoredHand extends HandHistory {
  heroSeat: number;
  /** "Replay this deal" hands are practice re-runs and are left out of session totals. */
  isReplay: boolean;
  /** 1 when flagged, for the IndexedDB index (booleans cannot be indexed). */
  flaggedKey: 0 | 1;
  /** The hero's position in this hand (indexed for History filters; added in database version 2). */
  heroPosition: Position | null;
  /** How a practice hand was made: "Replay this deal" or "Play from here". */
  practiceKind?: 'replay' | 'playFromHere';
}

export interface SessionSummary {
  hands: number;
  netBb: number;
  bbPer100: number;
  vpip: number;
  pfr: number;
  flagged: string[];
}

/** Did the hero put money in voluntarily preflop, and did they raise? */
export function preflopFlags(hand: HandHistory, seat: number): { vpip: boolean; pfr: boolean } {
  let level = hand.bigBlind;
  let vpip = false;
  let pfr = false;
  for (const a of hand.actions) {
    if (a.street !== 'preflop') continue;
    const t = a.action;
    const to = t.type === 'raise' || t.type === 'allIn' ? t.to : t.type === 'bet' ? t.amount : null;
    if (a.seat === seat) {
      if (t.type === 'call' || t.type === 'bet' || t.type === 'raise' || t.type === 'allIn')
        vpip = true;
      if (to !== null && to > level) pfr = true;
    }
    if (to !== null && to > level) level = to;
  }
  return { vpip, pfr };
}

/**
 * One decimal place, half away from zero, as History and Stats show big blinds (-80.35 is -80.4).
 * The tiny nudge stops a sum like -80.34999999 (float error) from rounding the other way.
 */
const round1 = (x: number) => {
  const r = Math.round(Math.abs(x) * 10 + 1e-7) / 10;
  return x < 0 ? -r : r;
};

/** Totals for the session summary, from the stored hands (replays excluded). */
export function summarise(hands: readonly StoredHand[]): SessionSummary {
  const real = hands.filter((h) => !h.isReplay);
  let vpip = 0;
  let pfr = 0;
  let netBb = 0;
  for (const h of real) {
    const net = h.netResult[h.heroSeat] ?? 0;
    netBb += net / h.bigBlind;
    const f = preflopFlags(h, h.heroSeat);
    if (f.vpip) vpip++;
    if (f.pfr) pfr++;
  }
  const n = real.length;
  return {
    hands: n,
    netBb: round1(netBb),
    bbPer100: n === 0 ? 0 : round1((netBb / n) * 100),
    vpip: n === 0 ? 0 : round1((vpip / n) * 100),
    pfr: n === 0 ? 0 : round1((pfr / n) * 100),
    flagged: hands.filter((h) => h.flagged).map((h) => h.id),
  };
}
