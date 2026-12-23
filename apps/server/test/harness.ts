import { playerView, seededRng, type Rng } from '@pokermate/engine';
import type { Card } from '@pokermate/shared';
import type { ClientMsg, RoomSettings, ServerMsg } from '@pokermate/protocol';
import type { Clock } from '../src/clock';
import { RoomManager, type ClientConn } from '../src/manager';
import type { Room } from '../src/room';
import { RoomStore } from '../src/store';

/** A clock that only moves when a test says so. */
export class FakeClock implements Clock {
  t = Date.parse('2026-12-21T00:00:00Z');
  private timers: { id: number; at: number; fn: () => void }[] = [];
  private nextId = 1;
  now = () => this.t;
  setTimeout = (fn: () => void, ms: number) => {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + Math.max(0, ms), fn });
    return id;
  };
  clearTimeout = (id: unknown) => {
    this.timers = this.timers.filter((x) => x.id !== id);
  };
  /** Move time forward, running every timer that falls due on the way. */
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers
        .filter((x) => x.at <= end)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

/** Every card in a message, as text. */
export function cardsIn(text: string): Set<string> {
  return new Set(text.match(/"[2-9TJQKA][shdc]"/g)?.map((c) => c.slice(1, 3)) ?? []);
}

export class TestConn implements ClientConn {
  msgs: ServerMsg[] = [];
  /** Keep every message (off in the long simulation, where only the latest of each type matters). */
  keep = true;
  private latest = new Map<string, ServerMsg>();
  closed = false;
  /** Leak check failures, filled by the harness when it watches this connection. */
  leaks: string[] = [];
  watch: ((text: string) => void) | null = null;
  constructor(
    private readonly h: Harness,
    readonly ip = '10.0.0.1',
  ) {}
  send(msg: ServerMsg): void {
    const text = JSON.stringify(msg);
    this.watch?.(text);
    const parsed = JSON.parse(text) as ServerMsg;
    this.latest.set(parsed.t, parsed);
    if (this.keep) this.msgs.push(parsed);
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.h.manager.disconnect(this);
  }
  say(msg: ClientMsg | Record<string, unknown>): void {
    this.h.manager.receive(this, JSON.stringify(msg));
  }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return this.latest.get(t) as Extract<ServerMsg, { t: T }> | undefined;
  }
  all<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }>[] {
    return this.msgs.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[];
  }
  get playerId(): string | undefined {
    return this.last('joined')?.playerId;
  }
}

let keyN = 0;
export const newKey = () => `test-key-${String(++keyN).padStart(30, '0')}`;

export interface HarnessOptions {
  settings?: Partial<RoomSettings>;
  deckRng?: () => Rng;
  betweenHandsMs?: number;
}

export class Harness {
  clock = new FakeClock();
  store = new RoomStore();
  manager: RoomManager;
  private ids = 0;
  constructor(o: HarnessOptions = {}) {
    this.manager = new RoomManager({
      clock: this.clock,
      store: this.store,
      newId: () => `id-${++this.ids}`,
      codeRng: seededRng('00000000000000000000000000000abc'),
      ...(o.deckRng ? { deckRng: o.deckRng } : {}),
      betweenHandsMs: o.betweenHandsMs ?? 0,
    });
  }

  conn(ip?: string): TestConn {
    return new TestConn(this, ip);
  }

  private firstRoom: Room | null = null;
  /** The first room created (kept after it closes). */
  get room(): Room {
    this.firstRoom ??= [...this.manager.rooms.values()][0] ?? null;
    return this.firstRoom!;
  }

  /** Host creates a room; returns the host's connection and the code. */
  create(
    settings: Partial<RoomSettings> = {},
    password?: string,
  ): { host: TestConn; code: string; hostKey: string } {
    const host = this.conn();
    const hostKey = newKey();
    host.say({
      t: 'create',
      key: hostKey,
      nickname: 'Host',
      settings,
      ...(password ? { password } : {}),
    });
    return { host, code: host.last('joined')!.code, hostKey };
  }

  /** A friend asks to join and the host approves. */
  admit(
    host: TestConn,
    code: string,
    nickname: string,
    ip?: string,
  ): { conn: TestConn; key: string } {
    const conn = this.conn(ip);
    const key = newKey();
    conn.say({ t: 'join', key, code, nickname });
    const req = host.last('room')!.requests.find((r) => r.nickname === nickname)!;
    host.say({ t: 'host', cmd: 'approveJoin', target: req.requestId });
    return { conn, key };
  }

  /** A room with `n` seated players (host in seat 0), started. */
  table(
    n: number,
    o: Partial<RoomSettings> = {},
  ): { host: TestConn; code: string; players: TestConn[]; keys: string[] } {
    const { host, code, hostKey } = this.create({ tableSize: Math.max(n, 2), ...o });
    host.say({ t: 'sit', seat: 0 });
    const players = [host];
    const keys = [hostKey];
    for (let i = 1; i < n; i++) {
      const { conn, key } = this.admit(host, code, `P${i}`);
      conn.say({ t: 'sit', seat: i });
      players.push(conn);
      keys.push(key);
    }
    host.say({ t: 'host', cmd: 'start' });
    return { host, code, players, keys };
  }

  seatOf(conn: TestConn): number | null {
    for (const m of this.room.members.values()) if (m.conns.has(conn)) return m.seat;
    return null;
  }

  /** The connection whose turn it is. */
  actor(players: TestConn[]): TestConn {
    const seat = this.room.hand!.toAct!;
    return players.find((p) => this.seatOf(p) === seat)!;
  }

  /** Everyone still in an all-in hand picks how many times to run it. */
  runIt(players: TestConn[], runs: number): void {
    const hand = this.room.hand!;
    const live = new Set(hand.players.filter((p) => !p.folded).map((p) => p.seat));
    for (const p of players)
      if (live.has(this.seatOf(p) ?? -1)) p.say({ t: 'runs', handId: hand.config.meta.id, runs });
  }

  /**
   * Check every message to this connection: it may never contain another player's hole cards
   * unless they were shown at showdown.
   */
  watchForLeaks(conn: TestConn): void {
    conn.watch = (text) => {
      const hand = this.room.hand;
      if (!hand) return;
      const seat = this.seatOf(conn);
      const shown = new Set(hand.result?.showdown?.shown ?? []);
      const secret = new Set<Card>();
      for (const p of hand.players)
        if (p.seat !== seat && !shown.has(p.seat)) p.hole.forEach((c) => secret.add(c));
      for (const c of cardsIn(text))
        if (secret.has(c as Card)) conn.leaks.push(`${c} in ${text.slice(0, 80)}`);
    };
  }

  /** The browser's latest view equals what the server says that seat may see. */
  inSync(conn: TestConn): boolean {
    const hand = this.room.hand;
    const last = conn.last('view');
    if (!hand || !last) return false;
    const seat = this.seatOf(conn);
    const inHand = seat !== null && hand.players.some((p) => p.seat === seat);
    const expected = JSON.parse(JSON.stringify(playerView(hand, inHand ? seat! : -1)));
    return (
      last.handId === hand.config.meta.id && JSON.stringify(last.view) === JSON.stringify(expected)
    );
  }
}
