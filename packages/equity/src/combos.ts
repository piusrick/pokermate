import { RANKS, SUITS, type Card } from '@pokermate/shared';

export type Combo = [Card, Card];

/** The 169 starting-hand classes, e.g. "AA", "AKs", "AKo", strongest rank first. */
export function handClasses(): string[] {
  const out: string[] = [];
  for (let i = RANKS.length - 1; i >= 0; i--) {
    for (let j = i; j >= 0; j--) {
      const a = RANKS[i]!;
      const b = RANKS[j]!;
      if (i === j) out.push(`${a}${b}`);
      else out.push(`${a}${b}s`, `${a}${b}o`);
    }
  }
  return out;
}

/** All combos of a hand class: pairs 6, suited 4, offsuit 12. */
export function classCombos(hand: string): Combo[] {
  const r1 = hand[0];
  const r2 = hand[1];
  const kind = hand[2];
  if (!r1 || !r2 || !RANKS.includes(r1 as never) || !RANKS.includes(r2 as never)) {
    throw new RangeError(`Not a hand class: ${hand}`);
  }
  const out: Combo[] = [];
  if (r1 === r2) {
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++)
        out.push([`${r1}${SUITS[i]!}` as Card, `${r2}${SUITS[j]!}` as Card]);
  } else if (kind === 's') {
    for (const s of SUITS) out.push([`${r1}${s}` as Card, `${r2}${s}` as Card]);
  } else if (kind === 'o') {
    for (const s1 of SUITS)
      for (const s2 of SUITS) if (s1 !== s2) out.push([`${r1}${s1}` as Card, `${r2}${s2}` as Card]);
  } else {
    throw new RangeError(`Not a hand class: ${hand}`);
  }
  return out;
}

/** Hand class of two hole cards, e.g. ["Ks","Ah"] -> "AKo". */
export function comboClass([a, b]: readonly [Card, Card]): string {
  const ia = RANKS.indexOf(a[0] as never);
  const ib = RANKS.indexOf(b[0] as never);
  const [hi, lo] = ia >= ib ? [a, b] : [b, a];
  if (hi[0] === lo[0]) return `${hi[0]}${lo[0]}`;
  return `${hi[0]}${lo[0]}${hi[1] === lo[1] ? 's' : 'o'}`;
}

/** Combos of a list of hand classes, minus any that use a blocked card. */
export function rangeCombos(classes: readonly string[], blocked: readonly Card[] = []): Combo[] {
  const dead = new Set(blocked);
  return classes.flatMap(classCombos).filter(([a, b]) => !dead.has(a) && !dead.has(b));
}
