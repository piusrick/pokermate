import { PROFILE_IDS, type Difficulty } from '@pokermate/bots';
import { randomInt, shuffle, type Rng } from '@pokermate/engine';
import botNames from '../../../../data/table/bot-names.json';

/** The player always sits in seat 0; bots fill seats 1 and up. */
export const HERO_SEAT = 0;

/** Bot games use 150/300 blinds, so 30,000 chips is 100 big blinds (docs/DECISIONS.md). */
export const SMALL_BLIND = 150;
export const BIG_BLIND = 300;

export type AmountDisplay = 'chips' | 'bb';

export const TABLE_SIZES = [2, 6, 8, 9, 10] as const;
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
  /** Show amounts as chips (default) or big blinds. */
  amountDisplay: AmountDisplay;
  /** Dealer prompts and bot remarks at the table. */
  chatter: boolean;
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
    amountDisplay: 'chips',
    chatter: true,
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
    amountDisplay: s.amountDisplay === 'bb' ? 'bb' : 'chips',
    chatter: s.chatter !== false,
  };
}

/** Turn "random" seats into concrete profiles. */
export function resolveBots(s: PlaySetup, rng: Rng): string[] {
  return s.bots.map((b) => (b === 'random' ? PROFILE_IDS[randomInt(rng, PROFILE_IDS.length)]! : b));
}

/** A different name for each bot seat, from data/table/bot-names.json. */
export function pickBotNames(count: number, rng: Rng): string[] {
  return shuffle(botNames.names, rng).slice(0, count);
}
