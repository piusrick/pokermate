import Dexie, { type Table } from 'dexie';
import { positionOf } from '@pokermate/stats';
import type { Form } from '@pokermate/bots';
import type { PostflopSpot, PostflopStreet, PostflopTopic } from '@pokermate/coach';
import type { HandState, TableState } from '@pokermate/engine';
import type { Action, ReviewedDecision } from '@pokermate/shared';
import type { PlaySetup } from '../game/setup';
import type { StoredHand } from '../game/summary';
import type { ChartAction, RangePack, ReviewItem } from '@pokermate/trainer';

export const SCHEMA_VERSION = 5;

export type CoachModeName = 'off' | 'onRequest' | 'always' | 'review';

export interface SessionRecord {
  schemaVersion: number;
  id: string;
  startedAt: string;
  endedAt: string | null;
  setup: PlaySetup;
  heroSeat: number;
  /** Profile id for each bot seat, after "random mix" was resolved. */
  botProfiles: Record<number, string>;
  /** Display name for each bot seat (sessions from before names were added have none). */
  botNames?: Record<number, string>;
  /** Each bot's form today, never shown to the player (older sessions have none: a normal day). */
  botForm?: Record<number, Form>;
}

export interface HandMeta {
  id: string;
  botSeed: string;
  flagged: boolean;
  isReplay: boolean;
  practiceKind?: 'replay' | 'playFromHere';
  /** The coach's suggestion at each hero decision, by action seq (see coach/advice.ts encodeAdvice). */
  coachAdvice?: Record<number, string>;
  /** The coach mode at each hero decision, by action seq (added with My leaks). */
  coachModes?: Record<number, CoachModeName>;
}

/** The game in progress, saved after every action so a refresh resumes the same hand. */
export interface CurrentGame {
  id: 'current';
  schemaVersion: number;
  sessionId: string;
  table: TableState;
  hand: HandState | null;
  handMeta: HandMeta | null;
  /** Id of the last finished, non-replay hand (for "Replay this deal"). */
  lastHandId: string | null;
  updatedAt: string;
}

export interface SettingsRecord {
  id: 'settings';
  schemaVersion: number;
  language: string;
  /** Virtual coach mode (M4); "always" when not set. */
  coachMode?: CoachModeName;
  /** Range pack the coach and the equity drill use (M4); the starter pack when not set. */
  coachPackId?: string;
  /** Settings screen choices (M5, database version 4); see settings/store.ts. */
  preferences?: Partial<import('../settings/store').Preferences>;
}

/** One drill answer (docs/SPEC.md DrillAttempt, plus the fields the hub and Stats filter on). */
export interface DrillAttempt {
  id: string;
  drill: 'preflop' | 'outs' | 'potOdds' | 'equity' | 'rule24' | 'combos' | 'postflop';
  /** Which question: for the preflop trainer, "chartId|handClass". */
  promptRef: string;
  /**
   * The action chosen (preflop), the number entered (odds drills) or the action and its street
   * total, e.g. "bet:900" (postflop); null when time ran out.
   */
  answer: ChartAction | number | `${Action['type']}:${number}` | null;
  correct: boolean | 'inaccurate';
  /** The same as `correct` as text, because IndexedDB cannot index true/false. */
  result: 'right' | 'wrong' | 'inaccurate';
  msTaken: number;
  at: string;
  /** One run of a drill (a Quick 20, a timed set and so on). */
  runId: string;
  mode: string;
  packId?: string;
  chartId?: string;
  heroPos?: string;
  /** Postflop trainer: the street, what the spot was about and where it came from. */
  street?: PostflopStreet;
  topics?: PostflopTopic[];
  source?: PostflopSpot['source'];
  /** The coach mode during the answer, and whether the hint was shown first. */
  coachMode?: string;
  hinted?: boolean;
}

/** A range pack kept on this device (the starter pack is built in and only stored once edited). */
export interface RangePackRecord extends RangePack {
  updatedAt: string;
}

/** A stored hand's decisions compared with the coach. Only a cache: it can always be rebuilt. */
export interface HandReview {
  /** The hand's id. */
  id: string;
  /** The ranges and rules it was judged by; a hand is judged again when they change. */
  basis: string;
  decisions: ReviewedDecision[];
}

export class PokerMateDB extends Dexie {
  sessions!: Table<SessionRecord, string>;
  hands!: Table<StoredHand, string>;
  settings!: Table<SettingsRecord, string>;
  current!: Table<CurrentGame, string>;
  ranges!: Table<RangePackRecord, string>;
  drillAttempts!: Table<DrillAttempt, string>;
  reviewQueue!: Table<ReviewItem, string>;
  handReviews!: Table<HandReview, string>;

  constructor(name = 'pokermate') {
    super(name);
    // Spec tables (sessions, hands, settings) plus `current` for the hand in progress.
    this.version(1).stores({
      sessions: 'id, startedAt',
      hands: 'id, sessionId, startedAt, flaggedKey, *tags',
      settings: 'id',
      current: 'id',
    });
    // Version 2 (M3): index the hero's position for History filters; fill it in for old hands.
    this.version(2)
      .stores({ hands: 'id, sessionId, startedAt, flaggedKey, *tags, heroPosition' })
      .upgrade((tx) =>
        tx
          .table<StoredHand, string>('hands')
          .toCollection()
          .modify((h) => {
            h.heroPosition = positionOf(h, h.heroSeat);
            h.schemaVersion ??= 1;
          }),
      );
    // Version 3 (M4): range packs, drill answers and the Mistakes Only queue.
    this.version(3).stores({
      ranges: 'id',
      drillAttempts: 'id, drill, at, result, runId',
      reviewQueue: 'id, dueAt, drill',
    });
    // Version 4 (M5): settings gain `preferences` (no new index); hands and drills are untouched.
    this.version(4).stores({});
    // Version 5 (My leaks): each hand's decisions against the coach, worked out once.
    this.version(5).stores({ handReviews: 'id' });
  }
}

let instance: PokerMateDB | null = null;

export function db(): PokerMateDB {
  instance ??= new PokerMateDB();
  return instance;
}

/** Tests use a fresh database each time. */
export function setDatabase(next: PokerMateDB): void {
  instance = next;
}
