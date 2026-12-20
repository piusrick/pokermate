import { PROFILE_IDS, type Difficulty } from '@pokermate/bots';
import { randomInt, type Rng } from '@pokermate/engine';

/** The player always sits in seat 0; bots fill seats 1 and up. */
export const HERO_SEAT = 0;

export const TABLE_SIZES = [2, 6, 9, 10] as const;
export type TableSize = (typeof TABLE_SIZES)[number];
export type SeatChoice = (typeof PROFILE_IDS)[number] | 'random';

export interface PlaySetup {
  tableSize: TableSize;
  /** Starting stack in big blinds, 20 to 200. */
  stackBb: number;
  autoTopUp: boolean;
  /** One entry per bot seat (seats 1 to tableSize - 1). */
  bots: SeatChoice[];
  difficulty: Difficulty;
  /** Bot thinking delay, 0 to 2,000 ms. */
  botDelayMs: number;
}

export const MIN_STACK_BB = 20;
export const MAX_STACK_BB = 200;
export const MAX_BOT_DELAY_MS = 2000;

export function defaultSetup(tableSize: TableSize = 6): PlaySetup {
  return {
    tableSize,
    stackBb: 100,
    autoTopUp: true,
    bots: Array.from({ length: tableSize - 1 }, () => 'random' as const),
    difficulty: 'medium',
    botDelayMs: 800,
  };
}

/** Clamp every field to its allowed range. */
export function normalizeSetup(s: PlaySetup): PlaySetup {
  const tableSize = (TABLE_SIZES as readonly number[]).includes(s.tableSize) ? s.tableSize : 6;
  const bots = Array.from({ length: tableSize - 1 }, (_, i) => s.bots[i] ?? 'random');
  return {
    tableSize,
    stackBb: Math.round(Math.min(MAX_STACK_BB, Math.max(MIN_STACK_BB, s.stackBb || 100))),
    autoTopUp: s.autoTopUp,
    bots,
    difficulty: s.difficulty,
    botDelayMs: Math.round(Math.min(MAX_BOT_DELAY_MS, Math.max(0, s.botDelayMs))),
  };
}

/** Turn "random" seats into concrete profiles. */
export function resolveBots(s: PlaySetup, rng: Rng): string[] {
  return s.bots.map((b) => (b === 'random' ? PROFILE_IDS[randomInt(rng, PROFILE_IDS.length)]! : b));
}
