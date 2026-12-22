import { createHash, randomUUID } from 'node:crypto';
import { secureRng, type Rng } from '@pokermate/engine';
import {
  checkSettings,
  generateRoomCode,
  isRoomCode,
  parseClientMsg,
  type ClientMsg,
  type ErrorCode,
} from '@pokermate/protocol';
import type { Clock } from './clock';
import { Room, type Conn } from './room';
import type { RoomStore } from './store';

export interface ManagerOptions {
  clock: Clock;
  store: RoomStore;
  newId?: () => string;
  /** Room codes; the secure source unless a test fixes it. */
  codeRng?: Rng;
  /** Deck randomness for every room (tests only); the secure source by default. */
  deckRng?: () => Rng;
  betweenHandsMs?: number;
  /** Wrong codes or passwords allowed per address per window before a block. */
  maxWrongTries?: number;
  wrongTryWindowMs?: number;
}

/** A connection with where it came from, for the wrong-code limit. */
export interface ClientConn extends Conn {
  ip: string;
}

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** All open rooms, the join and reconnect rules, and the wrong-code limit. */
export class RoomManager {
  readonly rooms = new Map<string, Room>();
  /** Which room (and player or request) each connection belongs to. */
  private attached = new Map<Conn, Room>();
  private wrongTries = new Map<string, { count: number; first: number; blockedUntil: number }>();
  private readonly o: ManagerOptions;
  private readonly codeRng: Rng;

  constructor(o: ManagerOptions) {
    this.o = o;
    this.codeRng = o.codeRng ?? secureRng();
  }

  private newId(): string {
    return this.o.newId ? this.o.newId() : randomUUID();
  }

  /** Handle one raw message from a browser. */
  receive(conn: ClientConn, text: string): void {
    const msg = parseClientMsg(text);
    if ('error' in msg) return conn.send({ t: 'error', code: msg.error });
    const err = this.route(conn, msg);
    if (err) conn.send({ t: 'error', code: err });
  }

  disconnect(conn: Conn): void {
    const room = this.attached.get(conn);
    this.attached.delete(conn);
    room?.detach(conn);
  }

  private route(conn: ClientConn, msg: ClientMsg): ErrorCode | null {
    switch (msg.t) {
      case 'create':
        return this.create(conn, msg);
      case 'join':
        return this.join(conn, msg);
      case 'resume':
        return this.resume(conn, msg.key, msg.code);
      default: {
        const room = this.attached.get(conn);
        if (!room) return 'notInRoom';
        const member = [...room.members.values()].find((m) => m.conns.has(conn));
        // A join request that is still waiting may send nothing but "leave".
        if (!member) return msg.t === 'leave' ? (conn.close(), null) : 'notInRoom';
        room.handle(member, msg);
        return null;
      }
    }
  }

  private create(conn: ClientConn, msg: Extract<ClientMsg, { t: 'create' }>): ErrorCode | null {
    if (this.attached.has(conn)) return 'notNow';
    const checked = checkSettings(msg.settings);
    if (!checked.ok) return 'badSettings';
    let code: string;
    do code = generateRoomCode(this.codeRng);
    while (this.rooms.has(code));
    const id = this.newId();
    this.o.store.saveRoom(id, code, checked.settings, this.o.clock.now());
    const room = new Room({
      id,
      code,
      settings: checked.settings,
      password: msg.password ?? null,
      host: { playerId: this.newId(), keyHash: hashKey(msg.key), nickname: msg.nickname, conn },
      clock: this.o.clock,
      store: this.o.store,
      newId: () => this.newId(),
      ...(this.o.deckRng ? { rng: this.o.deckRng } : {}),
      ...(this.o.betweenHandsMs !== undefined ? { betweenHandsMs: this.o.betweenHandsMs } : {}),
      onClosed: (r) => this.rooms.delete(r.code),
    });
    this.rooms.set(code, room);
    this.attached.set(conn, room);
    room.broadcastRoom();
    return null;
  }

  /** Too many wrong codes or passwords from one address: refuse for a while. */
  private blocked(ip: string): boolean {
    const w = this.wrongTries.get(ip);
    return !!w && w.blockedUntil > this.o.clock.now();
  }

  private wrong(ip: string): void {
    const now = this.o.clock.now();
    const windowMs = this.o.wrongTryWindowMs ?? 60_000;
    const max = this.o.maxWrongTries ?? 5;
    let w = this.wrongTries.get(ip);
    if (!w || now - w.first > windowMs) w = { count: 0, first: now, blockedUntil: 0 };
    w.count++;
    if (w.count >= max) w.blockedUntil = now + windowMs;
    this.wrongTries.set(ip, w);
  }

  private join(conn: ClientConn, msg: Extract<ClientMsg, { t: 'join' }>): ErrorCode | null {
    if (this.blocked(conn.ip)) return 'rateLimited';
    const room = isRoomCode(msg.code) ? this.rooms.get(msg.code) : undefined;
    if (!room || room.closed) {
      this.wrong(conn.ip);
      return 'badCode';
    }
    if (room.password !== null && msg.password !== room.password) {
      this.wrong(conn.ip);
      return 'badPassword';
    }
    const keyHash = hashKey(msg.key);
    const member = room.memberByKey(keyHash);
    this.attached.set(conn, room);
    // Someone already approved (for example after clearing the page) comes straight back in.
    if (member) room.reattach(member, conn);
    else room.requestJoin(keyHash, msg.nickname, conn);
    return null;
  }

  private resume(conn: ClientConn, key: string, code: string): ErrorCode | null {
    if (this.blocked(conn.ip)) return 'rateLimited';
    const room = this.rooms.get(code);
    if (!room || room.closed) {
      this.wrong(conn.ip);
      return 'roomClosed';
    }
    const keyHash = hashKey(key);
    const member = room.memberByKey(keyHash);
    if (member) {
      this.attached.set(conn, room);
      room.reattach(member, conn);
      return null;
    }
    const request = room.requestByKey(keyHash);
    if (request) {
      this.attached.set(conn, room);
      request.conns.add(conn);
      conn.send({ t: 'waiting' });
      return null;
    }
    return 'unknownKey';
  }

  /** Close rooms idle longer than their setting. Run every minute. */
  sweep(): void {
    const now = this.o.clock.now();
    for (const room of [...this.rooms.values()]) {
      if (now - room.lastActiveAt > room.settings.idleCloseMin * 60_000) {
        room.closeIdle();
        this.rooms.delete(room.code);
      }
    }
    for (const [conn, room] of this.attached)
      if (!this.rooms.has(room.code)) this.attached.delete(conn);
  }
}
