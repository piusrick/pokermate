import Dexie, { type Table } from 'dexie';
import { positionOf } from '@pokermate/stats';
import type { HandState, TableState } from '@pokermate/engine';
import type { PlaySetup } from '../game/setup';
import type { StoredHand } from '../game/summary';

export const SCHEMA_VERSION = 2;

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
}

export interface HandMeta {
  id: string;
  botSeed: string;
  flagged: boolean;
  isReplay: boolean;
  practiceKind?: 'replay' | 'playFromHere';
  /** The coach's suggestion at each hero decision, by action seq (see coach/advice.ts encodeAdvice). */
  coachAdvice?: Record<number, string>;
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
  coachMode?: 'off' | 'onRequest' | 'always' | 'review';
}

export class PokerMateDB extends Dexie {
  sessions!: Table<SessionRecord, string>;
  hands!: Table<StoredHand, string>;
  settings!: Table<SettingsRecord, string>;
  current!: Table<CurrentGame, string>;

  constructor(name = 'pokermate') {
    super(name);
    // Spec tables (sessions, hands, settings) plus `current` for the hand in progress.
    // ranges, drillAttempts and reviewQueue arrive with the milestones that use them.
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
