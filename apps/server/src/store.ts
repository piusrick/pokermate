import Database from 'better-sqlite3';
import type { HandHistory } from '@pokermate/shared';
import { historyForSeat, type RoomSettings } from '@pokermate/protocol';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What the room server keeps (docs/SPEC.md privacy rule): rooms with their settings, nicknames
 * and room hands. No emails, no accounts, no money. Hands are deleted a chosen number of days
 * (30 to 90) after the room closes.
 */
export class RoomStore {
  private db: Database.Database;

  constructor(path = ':memory:') {
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        settings TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        closed_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS players (
        room_id TEXT NOT NULL,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        PRIMARY KEY (room_id, player_id)
      );
      CREATE TABLE IF NOT EXISTS hands (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        body TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS hands_room ON hands (room_id);
    `);
  }

  saveRoom(id: string, code: string, settings: RoomSettings, now: number): void {
    this.db
      .prepare('INSERT INTO rooms (id, code, settings, created_at) VALUES (?, ?, ?, ?)')
      .run(id, code, JSON.stringify(settings), now);
  }

  savePlayer(roomId: string, playerId: string, nickname: string): void {
    this.db
      .prepare('INSERT OR REPLACE INTO players (room_id, player_id, nickname) VALUES (?, ?, ?)')
      .run(roomId, playerId, nickname);
  }

  closeRoom(id: string, now: number): void {
    this.db
      .prepare('UPDATE rooms SET closed_at = ? WHERE id = ? AND closed_at IS NULL')
      .run(now, id);
  }

  saveHand(roomId: string, history: HandHistory): void {
    this.db
      .prepare('INSERT INTO hands (id, room_id, started_at, body) VALUES (?, ?, ?, ?)')
      .run(history.id, roomId, history.startedAt, JSON.stringify(history));
  }

  /** A player's own copy of the room's hands: only their cards and cards shown at showdown. */
  handsForPlayer(roomId: string, playerId: string): HandHistory[] {
    const rows = this.db
      .prepare('SELECT body FROM hands WHERE room_id = ? ORDER BY started_at')
      .all(roomId) as { body: string }[];
    const out: HandHistory[] = [];
    for (const { body } of rows) {
      const h = JSON.parse(body) as HandHistory;
      const seat = h.seats.find((s) => s.playerId === playerId)?.seat;
      if (seat !== undefined) out.push(historyForSeat(h, seat));
    }
    return out;
  }

  countHands(roomId?: string): number {
    const row = (
      roomId === undefined
        ? this.db.prepare('SELECT COUNT(*) n FROM hands').get()
        : this.db.prepare('SELECT COUNT(*) n FROM hands WHERE room_id = ?').get(roomId)
    ) as { n: number };
    return row.n;
  }

  /** Daily clean-up: delete everything about rooms closed longer ago than their history period. */
  cleanUp(now: number): number {
    const rooms = this.db
      .prepare('SELECT id, settings, closed_at FROM rooms WHERE closed_at IS NOT NULL')
      .all() as { id: string; settings: string; closed_at: number }[];
    let deleted = 0;
    const drop = this.db.transaction((id: string) => {
      deleted += this.db.prepare('DELETE FROM hands WHERE room_id = ?').run(id).changes;
      this.db.prepare('DELETE FROM players WHERE room_id = ?').run(id);
      this.db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
    });
    for (const r of rooms) {
      const days = (JSON.parse(r.settings) as RoomSettings).historyDays;
      if (now - r.closed_at > days * DAY_MS) drop(r.id);
    }
    return deleted;
  }

  /** Copy the database to a file (nightly backup). */
  async backup(path: string): Promise<void> {
    await this.db.backup(path);
  }

  close(): void {
    this.db.close();
  }
}
