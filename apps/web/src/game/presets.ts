import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView } from '@pokermate/engine';

export interface Preset {
  /** Locale key and interpolation for the label. */
  labelKey: string;
  labelValues?: Record<string, string | number>;
  /** Total for this street (the engine's bet amount or raise-to). */
  to: number;
  allIn: boolean;
}

export const PREFLOP_MULTIPLIERS = [2, 2.5, 3, 4] as const;
export const POSTFLOP_FRACTIONS = [1 / 3, 1 / 2, 2 / 3, 1] as const;

/** The bet/raise range open to the player, or null if they cannot bet or raise. */
export function sizingRange(legal: LegalActions): { min: number; max: number } | null {
  if (legal.bet) return legal.bet;
  if (legal.raise) return legal.raise;
  if (legal.allIn && legal.allIn.to > legal.toCall)
    return { min: legal.allIn.to, max: legal.allIn.to };
  return null;
}

export function clampTo(legal: LegalActions, to: number): number {
  const range = sizingRange(legal);
  if (!range) return 0;
  return Math.min(range.max, Math.max(range.min, Math.round(to)));
}

/**
 * Preflop: 2x, 2.5x, 3x, 4x (of the big blind when unraised, of the current bet when facing a raise) and all-in.
 * Postflop: 1/3, 1/2, 2/3 and pot (pot after calling, for raises) and all-in.
 */
export function presets(view: PlayerView, legal: LegalActions): Preset[] {
  const range = sizingRange(legal);
  if (!range) return [];
  const out: Preset[] = [];
  if (view.street === 'preflop') {
    const base = view.currentBet > view.bigBlind ? view.currentBet : view.bigBlind;
    for (const m of PREFLOP_MULTIPLIERS) {
      out.push({
        labelKey: 'table.preset.times',
        labelValues: { x: m },
        to: clampTo(legal, base * m),
        allIn: false,
      });
    }
  } else {
    const potAfterCall = view.pot + legal.toCall;
    const labels = [
      'table.preset.third',
      'table.preset.half',
      'table.preset.twoThirds',
      'table.preset.pot',
    ];
    POSTFLOP_FRACTIONS.forEach((f, i) => {
      const to = view.currentBet === 0 ? view.pot * f : view.currentBet + potAfterCall * f;
      out.push({ labelKey: labels[i]!, to: clampTo(legal, to), allIn: false });
    });
  }
  out.push({ labelKey: 'table.preset.allIn', to: range.max, allIn: true });
  return out;
}

/** The action for a chosen street total: bet, raise or all-in. */
export function sizedAction(legal: LegalActions, to: number): Action {
  if (legal.allIn && to >= legal.allIn.to) return { type: 'allIn', to: legal.allIn.to };
  if (legal.bet) return { type: 'bet', amount: to };
  return { type: 'raise', to };
}
