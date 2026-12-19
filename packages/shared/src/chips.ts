import type { Chips } from './poker';

/** Bot games fix the big blind at 100 chips (docs/SPEC.md, Amounts). */
export const DEFAULT_BIG_BLIND: Chips = 100;
export const DEFAULT_SMALL_BLIND: Chips = 50;

/**
 * Convert chips to a big-blind figure for display, e.g. 250 -> "2.5".
 * Uses integer maths so there is never floating-point noise.
 */
export function chipsToBb(chips: Chips, bigBlind: Chips = DEFAULT_BIG_BLIND): string {
  if (!Number.isInteger(chips) || !Number.isInteger(bigBlind) || bigBlind <= 0) {
    throw new RangeError('chips and bigBlind must be integers, bigBlind > 0');
  }
  const sign = chips < 0 ? '-' : '';
  const abs = Math.abs(chips);
  const whole = Math.floor(abs / bigBlind);
  // Two decimal places, rounded half up, computed in integers.
  let hundredths = Math.round(((abs % bigBlind) * 100) / bigBlind);
  let w = whole;
  if (hundredths === 100) {
    w += 1;
    hundredths = 0;
  }
  if (hundredths === 0) return `${sign}${w}`;
  const frac = String(hundredths).padStart(2, '0').replace(/0$/, '');
  return `${sign}${w}.${frac}`;
}
