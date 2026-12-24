import {
  addPlayer,
  applyAction,
  chooseRuns,
  createHand,
  createTable,
  handHistory,
  legalActions,
  nextHand,
  playerView,
  recordHand,
  removePlayer,
  returnToPlay,
  secureRng,
  sitOut,
  timeoutAction,
  type HandState,
  type Rng,
  type TableState,
} from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import {
  CHAT_KEEP,
  CHAT_RATE,
  historyForSeat,
  type ChatMessage,
  MAX_REBUY,
  RUN_CHOICE_SEC,
  TIME_CHIP_SEC,
  type ClientMsg,
  type ErrorCode,
  type RoomInfo,
  type RoomPlayerInfo,
  type RoomSettings,
  type RoomStatus,
  type ServerMsg,
} from '@pokermate/protocol';
import type { Clock } from './clock';
import type { RoomStore } from './store';

/** One browser connection. A player may have more than one (for example two tabs). */
export interface Conn {
  send(msg: ServerMsg): void;
  close(): void;
}

interface Member {
  playerId: string;
  keyHash: string;
  nickname: string;
  conns: Set<Conn>;
  /** Seat at the table, or null before choosing one. */
  seat: number | null;
  /** Timeouts in a row; two sit the player out. */
  timeouts: number;
  /** Time chips left for the rest of the game. */
  timeChips: number;
  /** Starting stacks asked for and waiting for the host (0: none). */
  rebuyRequested: number;
  /** Starting stacks to get at the next automatic rebuy. */
  autoRebuy: number;
  /** Starting stacks received (first seat plus rebuys), for the result in big blinds. */
  buyIns: number;
  /** Chips taken away when removed by the host. */
  removedWith: number | null;
  lastEmojiAt: number;
  /** When this player's latest chat messages were sent, for the limit in CHAT_RATE. */
  chatTimes: number[];
}

interface JoinRequest {
  requestId: string;
  keyHash: string;
  nickname: string;
  conns: Set<Conn>;
}

export interface RoomOptions {
  id: string;
  code: string;
  settings: RoomSettings;
  password: string | null;
  host: { playerId: string; keyHash: string; nickname: string; conn: Conn };
  clock: Clock;
  store: RoomStore;
  newId: () => string;
  /** Deck randomness; always the secure source outside tests of the shuffle itself. */
  rng?: () => Rng;
  /** Pause after a hand so players can see the result, in ms. */
  betweenHandsMs?: number;
  onClosed?: (room: Room) => void;
}

/** A private room: the server deals and decides every hand (docs/SPEC.md F11). */
export class Room {
  readonly id: string;
  readonly code: string;
  readonly settings: RoomSettings;
  readonly password: string | null;
  readonly hostId: string;
  status: RoomStatus = 'waiting';
  lastActiveAt: number;
  table: TableState;
  hand: HandState | null = null;
  readonly members = new Map<string, Member>();
  readonly requests = new Map<string, JoinRequest>();
  private nextBlinds: { smallBlind: number; bigBlind: number } | null = null;
  /** The latest chat, in memory only: never stored, and gone when the room closes. */
  private chatLog: ChatMessage[] = [];
  private chatCount = 0;
  private pendingRemove = new Set<string>();
  private timer: unknown = null;
  private turn: { seat: number; chips: number } | null = null;
  /** A turn with time chips on it when the host paused: the bought time is kept. */
  private pausedTurn: { chips: number; leftMs: number } | null = null;
  /** Picks so far while all-in players choose how many times to run it. */
  private runPicks: Map<number, number> | null = null;
  private dealTimer: unknown = null;
  private readonly o: RoomOptions;

  constructor(o: RoomOptions) {
    this.o = o;
    this.id = o.id;
    this.code = o.code;
    this.settings = o.settings;
    this.password = o.password;
    this.hostId = o.host.playerId;
    this.lastActiveAt = o.clock.now();
    this.table = createTable({
      tableSize: o.settings.tableSize,
      players: [],
      smallBlind: o.settings.smallBlind,
      bigBlind: o.settings.bigBlind,
      joinRule: o.settings.joinRule,
    });
    this.addMember(o.host.playerId, o.host.keyHash, o.host.nickname, o.host.conn);
  }

  get closed(): boolean {
    return this.status === 'ended';
  }

  // ---- membership -------------------------------------------------------------------------

  private addMember(playerId: string, keyHash: string, nickname: string, conn: Conn): Member {
    const m: Member = {
      playerId,
      keyHash,
      nickname,
      conns: new Set([conn]),
      seat: null,
      timeouts: 0,
      timeChips: this.settings.timeChips,
      rebuyRequested: 0,
      autoRebuy: 1,
      buyIns: 0,
      removedWith: null,
      lastEmojiAt: -Infinity,
      chatTimes: [],
    };
    this.members.set(playerId, m);
    this.o.store.savePlayer(this.id, playerId, nickname);
    conn.send({ t: 'joined', playerId, code: this.code });
    conn.send({ t: 'chatLog', messages: this.chatLog });
    return m;
  }

  memberByKey(keyHash: string): Member | undefined {
    return [...this.members.values()].find((m) => m.keyHash === keyHash && m.removedWith === null);
  }

  requestByKey(keyHash: string): JoinRequest | undefined {
    return [...this.requests.values()].find((r) => r.keyHash === keyHash);
  }

  /** A friend asks to join. Until the host approves they get only "waiting", never table data. */
  requestJoin(keyHash: string, nickname: string, conn: Conn): void {
    const existing = this.requestByKey(keyHash);
    if (existing) {
      existing.conns.add(conn);
    } else {
      const requestId = this.o.newId();
      this.requests.set(requestId, { requestId, keyHash, nickname, conns: new Set([conn]) });
    }
    conn.send({ t: 'waiting' });
    this.touch();
    this.sendRoomTo(this.members.get(this.hostId)!);
  }

  /** Reconnect: same seat, same cards, no new approval. */
  reattach(member: Member, conn: Conn): void {
    member.conns.add(conn);
    conn.send({ t: 'joined', playerId: member.playerId, code: this.code });
    conn.send({ t: 'chatLog', messages: this.chatLog });
    this.broadcastRoom();
    if (this.hand) this.sendView(member);
    if (this.turn && this.timerDeadline !== null)
      conn.send({
        t: 'timer',
        seat: this.turn.seat,
        deadline: this.timerDeadline,
        chips: this.turn.chips,
      });
    const runs = this.runsMsg();
    if (runs) conn.send(runs);
  }

  detach(conn: Conn): void {
    for (const r of this.requests.values()) r.conns.delete(conn);
    for (const m of this.members.values()) {
      if (m.conns.delete(conn)) this.broadcastRoom();
    }
  }

  // ---- messages from players ---------------------------------------------------------------

  handle(member: Member, msg: ClientMsg): void {
    if (this.closed) return member.conns.forEach((c) => c.send({ t: 'closed' }));
    this.touch();
    const err = this.dispatch(member, msg);
    if (err) member.conns.forEach((c) => c.send({ t: 'error', code: err }));
  }

  private dispatch(m: Member, msg: ClientMsg): ErrorCode | null {
    switch (msg.t) {
      case 'sit':
        return this.sit(m, msg.seat);
      case 'sitOut':
        if (m.seat === null) return 'badSeat';
        this.table = sitOut(this.table, m.seat);
        this.broadcastRoom();
        return null;
      case 'back':
        if (m.seat === null) return 'badSeat';
        if (this.tablePlayer(m)!.stack <= 0) return 'notNow';
        this.table = returnToPlay(this.table, m.seat);
        m.timeouts = 0;
        this.broadcastRoom();
        this.maybeDeal();
        return null;
      case 'rebuy':
        return this.requestRebuy(m, msg.buyIns);
      case 'timeChip':
        return this.spendTimeChip(m, msg.handId);
      case 'act':
        return this.act(m, msg.handId, msg.action);
      case 'runs':
        return this.pickRuns(m, msg.handId, msg.runs);
      case 'host':
        if (m.playerId !== this.hostId) return 'notHost';
        return this.hostCommand(msg);
      case 'emoji':
        if (this.o.clock.now() - m.lastEmojiAt < 1000) return null;
        m.lastEmojiAt = this.o.clock.now();
        this.broadcast({ t: 'emoji', playerId: m.playerId, code: msg.code });
        return null;
      case 'chat':
        return this.chat(m, msg.text);
      case 'history':
        m.conns.forEach((c) =>
          c.send({ t: 'history', hands: this.o.store.handsForPlayer(this.id, m.playerId) }),
        );
        return null;
      case 'leave':
        m.conns.forEach((c) => c.close());
        m.conns.clear();
        this.broadcastRoom();
        return null;
      default:
        return 'badMessage';
    }
  }

  private chat(m: Member, text: string): ErrorCode | null {
    const now = this.o.clock.now();
    m.chatTimes = m.chatTimes.filter((at) => now - at < CHAT_RATE.windowMs);
    if (m.chatTimes.length >= CHAT_RATE.count) return 'chatTooFast';
    m.chatTimes.push(now);
    const message = { id: ++this.chatCount, playerId: m.playerId, nickname: m.nickname, text };
    this.chatLog = [...this.chatLog, message].slice(-CHAT_KEEP);
    this.broadcast({ t: 'chat', message });
    return null;
  }

  private tablePlayer(m: Member) {
    return this.table.players.find((p) => p.seat === m.seat);
  }

  private sit(m: Member, seat: number): ErrorCode | null {
    if (m.seat !== null) return 'notNow';
    if (!Number.isInteger(seat) || seat < 0 || seat >= this.settings.tableSize) return 'badSeat';
    if (this.table.players.some((p) => p.seat === seat)) return 'seatTaken';
    const midGame = this.hand !== null;
    this.table = addPlayer(
      this.table,
      { seat, name: m.nickname, stack: this.settings.startingStack, playerId: m.playerId },
      { midGame },
    );
    m.seat = seat;
    m.buyIns = 1;
    this.broadcastRoom();
    this.maybeDeal();
    return null;
  }

  /**
   * The most starting stacks one rebuy may be: nobody may buy in for more chips than the chip
   * leader has. One is always allowed, even when the leader has less than a starting stack.
   */
  private maxRebuy(): number {
    const leader = Math.max(0, ...this.table.players.map((p) => p.stack));
    return Math.min(MAX_REBUY, Math.max(1, Math.floor(leader / this.settings.startingStack)));
  }

  private requestRebuy(m: Member, buyIns: number): ErrorCode | null {
    const p = this.tablePlayer(m);
    if (!p) return 'notNow';
    if (this.settings.rebuy === 'off') return 'rebuyOff';
    if (p.stack > 0) {
      // Still has chips: with automatic rebuys this sets the size of the next one.
      if (this.settings.rebuy !== 'auto') return 'notNow';
      m.autoRebuy = buyIns;
      this.broadcastRoom();
      return null;
    }
    if (buyIns > this.maxRebuy()) return 'rebuyTooBig';
    // Automatic rebuys, and the host's own (the host is the one who approves), need no request.
    if (this.settings.rebuy === 'auto' || m.playerId === this.hostId)
      return this.giveRebuy(m, buyIns);
    m.rebuyRequested = buyIns;
    this.broadcastRoom();
    return null;
  }

  /** The chip leader may have lost chips since the request, so the limit is applied again here. */
  private giveRebuy(m: Member, asked: number): ErrorCode | null {
    if (m.seat === null) return 'notNow';
    const buyIns = Math.min(asked, this.maxRebuy());
    this.table = {
      ...this.table,
      players: this.table.players.map((p) =>
        p.seat === m.seat ? { ...p, stack: buyIns * this.settings.startingStack } : p,
      ),
    };
    this.table = returnToPlay(this.table, m.seat);
    m.buyIns += buyIns;
    m.rebuyRequested = 0;
    m.timeouts = 0;
    this.broadcastRoom();
    this.maybeDeal();
    return null;
  }

  private hostCommand(msg: Extract<ClientMsg, { t: 'host' }>): ErrorCode | null {
    switch (msg.cmd) {
      case 'start':
        if (this.status !== 'waiting') return 'notNow';
        this.status = 'running';
        this.broadcastRoom();
        this.maybeDeal();
        return null;
      case 'pause':
        if (this.status !== 'running') return 'notNow';
        this.status = 'paused';
        if (this.turn?.chips && this.timerDeadline !== null)
          this.pausedTurn = {
            chips: this.turn.chips,
            leftMs: this.timerDeadline - this.o.clock.now(),
          };
        this.clearTurnTimer();
        this.broadcastRoom();
        return null;
      case 'resume':
        if (this.status !== 'paused') return 'notNow';
        this.status = 'running';
        this.broadcastRoom();
        if (this.hand?.status === 'betting') this.startTurn();
        else if (this.hand?.status === 'choosing') this.startRunChoice();
        else this.maybeDeal();
        return null;
      case 'end':
        this.end();
        return null;
      case 'remove': {
        const m = msg.target ? this.members.get(msg.target) : undefined;
        if (!m || m.playerId === this.hostId || m.removedWith !== null) return 'badMessage';
        if (this.inCurrentHand(m)) this.pendingRemove.add(m.playerId);
        else this.removeNow(m);
        this.broadcastRoom();
        return null;
      }
      case 'approveJoin':
      case 'declineJoin': {
        const r = msg.target ? this.requests.get(msg.target) : undefined;
        if (!r) return 'badMessage';
        this.requests.delete(r.requestId);
        if (msg.cmd === 'declineJoin') {
          r.conns.forEach((c) => {
            c.send({ t: 'declined' });
            c.close();
          });
        } else {
          const [first, ...rest] = [...r.conns];
          if (!first) return null; // they left before approval
          const m = this.addMember(this.o.newId(), r.keyHash, r.nickname, first);
          for (const c of rest) {
            m.conns.add(c);
            c.send({ t: 'joined', playerId: m.playerId, code: this.code });
            c.send({ t: 'chatLog', messages: this.chatLog });
          }
          if (this.hand) this.sendView(m);
        }
        this.broadcastRoom();
        return null;
      }
      case 'approveRebuy': {
        const m = msg.target ? this.members.get(msg.target) : undefined;
        if (!m?.rebuyRequested) return 'badMessage';
        return this.giveRebuy(m, m.rebuyRequested);
      }
      case 'setBlinds': {
        const b = msg.blinds;
        if (!b || b.bigBlind < 2 || b.smallBlind < 1 || b.smallBlind > b.bigBlind)
          return 'badSettings';
        this.nextBlinds = { smallBlind: b.smallBlind, bigBlind: b.bigBlind };
        this.broadcastRoom();
        if (!this.hand) this.maybeDeal();
        return null;
      }
    }
  }

  private inCurrentHand(m: Member): boolean {
    return (
      this.hand !== null &&
      this.hand.status !== 'complete' &&
      m.seat !== null &&
      this.hand.players.some((p) => p.seat === m.seat)
    );
  }

  private removeNow(m: Member): void {
    const stack = this.tablePlayer(m)?.stack ?? 0;
    if (m.seat !== null) this.table = removePlayer(this.table, m.seat);
    m.removedWith = stack;
    m.seat = null;
    m.conns.forEach((c) => {
      c.send({ t: 'removed' });
      c.close();
    });
    m.conns.clear();
    this.pendingRemove.delete(m.playerId);
  }

  // ---- hands -------------------------------------------------------------------------------

  private act(m: Member, handId: string, action: Action): ErrorCode | null {
    const hand = this.hand;
    if (!hand || hand.status !== 'betting' || hand.config.meta.id !== handId) return 'oldHand';
    if (this.status !== 'running') return 'notNow';
    if (m.seat === null || hand.toAct !== m.seat) return 'notYourTurn';
    const r = applyAction(hand, action, m.seat);
    if (!r.ok) return 'illegalAction';
    m.timeouts = 0;
    this.hand = r.state;
    this.afterAction();
    return null;
  }

  private afterAction(): void {
    this.clearTurnTimer();
    this.broadcastViews();
    this.goOn();
  }

  /** After a deal, an action or a run choice: whatever comes next in this hand. */
  private goOn(): void {
    if (this.hand!.status === 'complete') this.finishHand();
    else if (this.hand!.status === 'choosing') this.startRunChoice();
    else this.startTurn();
  }

  // ---- running it more than once -----------------------------------------------------------

  /**
   * All-in with cards to come: everyone still in the hand picks once, twice or three times. The
   * picks are open and can be changed until time is up, so players can agree. The same pick from
   * everyone is dealt at once; when time is up the lowest number counts, and no pick means once.
   */
  private startRunChoice(): void {
    if (this.status !== 'running') return;
    this.runPicks ??= new Map();
    this.clearTimerOnly();
    const ms = RUN_CHOICE_SEC * 1000;
    this.timerDeadline = this.o.clock.now() + ms;
    this.timer = this.o.clock.setTimeout(() => this.settleRuns(), ms);
    this.broadcast(this.runsMsg()!);
  }

  private runsMsg(): Extract<ServerMsg, { t: 'runs' }> | null {
    if (!this.runPicks || !this.hand || this.timerDeadline === null) return null;
    return {
      t: 'runs',
      handId: this.hand.config.meta.id,
      deadline: this.timerDeadline,
      picks: Object.fromEntries(this.runPicks),
    };
  }

  /** The seats that choose: everyone who has not folded. */
  private choosers(): number[] {
    return this.hand!.players.filter((p) => !p.folded).map((p) => p.seat);
  }

  private pickRuns(m: Member, handId: string, runs: number): ErrorCode | null {
    const hand = this.hand;
    if (!hand || hand.status !== 'choosing' || hand.config.meta.id !== handId) return 'oldHand';
    if (this.status !== 'running' || !this.runPicks) return 'notNow';
    if (m.seat === null || !this.choosers().includes(m.seat)) return 'notYourTurn';
    this.runPicks.set(m.seat, runs);
    this.broadcast(this.runsMsg()!);
    const picks = this.choosers().map((s) => this.runPicks!.get(s));
    if (picks.every((p) => p === runs)) this.settleRuns();
    return null;
  }

  private settleRuns(): void {
    const runs = Math.min(...this.choosers().map((s) => this.runPicks?.get(s) ?? 1));
    this.runPicks = null;
    const r = chooseRuns(this.hand!, runs);
    if (!r.ok) throw new Error(r.error.message);
    this.hand = r.state;
    this.afterAction();
  }

  /** Deal the next hand if the game is running and at least two players can play. */
  maybeDeal(): void {
    if (this.status !== 'running' || this.dealTimer !== null) return;
    if (this.hand && this.hand.status !== 'complete') return;
    if (this.nextBlinds) {
      this.table = { ...this.table, ...this.nextBlinds };
      this.nextBlinds = null;
    }
    const next = nextHand(this.table);
    if (!next) return;
    this.table = next.table;
    this.hand = createHand(
      {
        ...next.config,
        runChoice: true,
        meta: {
          id: this.o.newId(),
          sessionId: this.id,
          mode: 'room',
          startedAt: new Date(this.o.clock.now()).toISOString(),
        },
      },
      { rng: (this.o.rng ?? secureRng)() },
    );
    this.broadcastRoom();
    this.broadcastViews();
    this.goOn();
  }

  private finishHand(): void {
    const hand = this.hand!;
    const history = handHistory(hand);
    this.o.store.saveHand(this.id, history);
    for (const m of this.members.values()) {
      if (m.seat !== null && hand.players.some((p) => p.seat === m.seat)) {
        const own = historyForSeat(history, m.seat);
        m.conns.forEach((c) => c.send({ t: 'hand', history: own }));
      }
    }
    this.table = recordHand(this.table, {
      buttonSeat: hand.buttonSeat,
      netResult: hand.result!.netResult,
    });
    // Two or three boards take longer to read than one. Set before any automatic rebuy,
    // which would otherwise deal the next hand at once.
    const pause = (this.o.betweenHandsMs ?? 3000) * (hand.result!.boards?.length ?? 1);
    this.dealTimer = this.o.clock.setTimeout(() => {
      this.dealTimer = null;
      this.maybeDeal();
    }, pause);
    for (const id of [...this.pendingRemove]) {
      const m = this.members.get(id);
      if (m) this.removeNow(m);
    }
    // Players who just busted may rebuy at once when the room allows it.
    for (const m of this.members.values()) {
      const p = this.tablePlayer(m);
      if (p && p.stack <= 0 && this.settings.rebuy === 'auto') this.giveRebuy(m, m.autoRebuy);
    }
    this.broadcastRoom();
  }

  // ---- timers ------------------------------------------------------------------------------

  private timerDeadline: number | null = null;

  private startTurn(): void {
    const hand = this.hand!;
    const seat = hand.toAct;
    if (seat === null || this.status !== 'running') return;
    const kept = this.pausedTurn;
    this.pausedTurn = null;
    this.turn = { seat, chips: kept?.chips ?? 0 };
    this.setTimer(Math.max(this.settings.actionTimerSec * 1000, kept?.leftMs ?? 0));
  }

  private setTimer(ms: number): void {
    this.clearTimerOnly();
    this.timerDeadline = this.o.clock.now() + ms;
    this.timer = this.o.clock.setTimeout(() => this.timeOut(), ms);
    this.broadcast({
      t: 'timer',
      seat: this.turn!.seat,
      deadline: this.timerDeadline,
      chips: this.turn!.chips,
    });
  }

  private clearTimerOnly(): void {
    if (this.timer !== null) this.o.clock.clearTimeout(this.timer);
    this.timer = null;
    this.timerDeadline = null;
  }

  private clearTurnTimer(): void {
    this.clearTimerOnly();
    this.turn = null;
  }

  private memberAt(seat: number): Member | undefined {
    return [...this.members.values()].find((m) => m.seat === seat);
  }

  /** One time chip adds TIME_CHIP_SEC to the player's own turn; more than one may be used on a turn. */
  private spendTimeChip(m: Member, handId: string): ErrorCode | null {
    const hand = this.hand;
    if (!hand || hand.status !== 'betting' || hand.config.meta.id !== handId) return 'oldHand';
    if (m.seat === null || hand.toAct !== m.seat) return 'notYourTurn';
    if (!this.turn || this.timerDeadline === null || m.timeChips <= 0) return 'notNow';
    m.timeChips--;
    this.turn.chips++;
    this.setTimer(this.timerDeadline - this.o.clock.now() + TIME_CHIP_SEC * 1000);
    this.broadcastRoom();
    return null;
  }

  /** Check if possible, otherwise fold; two timeouts in a row sit the player out. */
  private timeOut(): void {
    const hand = this.hand!;
    const seat = this.turn!.seat;
    const r = applyAction(hand, timeoutAction(hand), seat);
    if (!r.ok) throw new Error(r.error.message);
    this.hand = r.state;
    const m = this.memberAt(seat);
    if (m && ++m.timeouts >= 2) {
      this.table = sitOut(this.table, seat);
      m.timeouts = 0;
      this.broadcastRoom();
    }
    this.afterAction();
  }

  // ---- end and close -------------------------------------------------------------------------

  /** End the game: a hand in progress is called off (stacks as before it), and everyone sees the result in big blinds. */
  end(): void {
    if (this.closed) return;
    this.clearTurnTimer();
    if (this.dealTimer !== null) this.o.clock.clearTimeout(this.dealTimer);
    this.dealTimer = null;
    this.runPicks = null;
    this.hand = null;
    this.status = 'ended';
    const bb = this.table.bigBlind;
    const results = [...this.members.values()]
      .filter((m) => m.buyIns > 0)
      .map((m) => {
        const stack = m.removedWith ?? this.tablePlayer(m)?.stack ?? 0;
        const net = stack - m.buyIns * this.settings.startingStack;
        return {
          playerId: m.playerId,
          nickname: m.nickname,
          bb: Math.round((net / bb) * 10) / 10,
          rebuys: m.buyIns - 1,
          chipsIn: m.buyIns * this.settings.startingStack,
          stack,
          net,
        };
      });
    this.broadcastRoom();
    this.broadcast({ t: 'summary', results });
    this.o.store.closeRoom(this.id, this.o.clock.now());
    this.o.onClosed?.(this);
  }

  /** Close after being idle: everyone is told and disconnected. */
  closeIdle(): void {
    if (!this.closed) this.end();
    for (const r of this.requests.values()) r.conns.forEach((c) => c.close());
    for (const m of this.members.values()) {
      m.conns.forEach((c) => {
        c.send({ t: 'closed' });
        c.close();
      });
      m.conns.clear();
    }
  }

  private touch(): void {
    this.lastActiveAt = this.o.clock.now();
  }

  // ---- what players see ----------------------------------------------------------------------

  /** Total chips in play plus chips taken away by removed players (for tests). */
  chipsAccounted(): { onTable: number; bought: number } {
    const onTable =
      this.table.players.reduce((a, p) => a + p.stack, 0) +
      [...this.members.values()].reduce((a, m) => a + (m.removedWith ?? 0), 0);
    const bought = [...this.members.values()].reduce((a, m) => a + m.buyIns, 0);
    return { onTable, bought: bought * this.settings.startingStack };
  }

  info(): RoomInfo {
    return {
      code: this.code,
      status: this.status,
      settings: {
        ...this.settings,
        smallBlind: this.table.smallBlind,
        bigBlind: this.table.bigBlind,
      },
      hasPassword: this.password !== null,
      hostPlayerId: this.hostId,
      nextBlinds: this.nextBlinds,
      maxRebuy: this.maxRebuy(),
    };
  }

  private players(): RoomPlayerInfo[] {
    return [...this.members.values()]
      .filter((m) => m.removedWith === null)
      .map((m) => {
        const p = this.tablePlayer(m);
        return {
          playerId: m.playerId,
          nickname: m.nickname,
          seat: m.seat,
          stack: p?.stack ?? 0,
          status: !p
            ? 'sittingOut'
            : p.status === 'sittingOut'
              ? 'sittingOut'
              : p.waitingForBigBlind
                ? 'waitingForBigBlind'
                : 'active',
          connected: m.conns.size > 0,
          timeChipsLeft: m.timeChips,
          rebuyRequested: Math.min(m.rebuyRequested, this.maxRebuy()),
          autoRebuy: m.autoRebuy,
          rebuys: Math.max(0, m.buyIns - 1),
        };
      });
  }

  private sendRoomTo(m: Member): void {
    const msg: ServerMsg = {
      t: 'room',
      room: this.info(),
      players: this.players(),
      requests:
        m.playerId === this.hostId
          ? [...this.requests.values()].map((r) => ({
              requestId: r.requestId,
              nickname: r.nickname,
            }))
          : [],
    };
    m.conns.forEach((c) => c.send(msg));
  }

  broadcastRoom(): void {
    for (const m of this.members.values()) this.sendRoomTo(m);
  }

  private broadcast(msg: ServerMsg): void {
    for (const m of this.members.values()) m.conns.forEach((c) => c.send(msg));
  }

  /** Each player gets a view with only their own cards (others only once shown at showdown). */
  private sendView(m: Member): void {
    const hand = this.hand;
    if (!hand) return;
    const inHand = m.seat !== null && hand.players.some((p) => p.seat === m.seat);
    const view = playerView(hand, inHand ? m.seat! : -1);
    m.conns.forEach((c) => c.send({ t: 'view', handId: hand.config.meta.id, view }));
  }

  private broadcastViews(): void {
    for (const m of this.members.values()) this.sendView(m);
  }

  /** For tests: whose turn it is and what is legal. */
  legal() {
    return this.hand ? legalActions(this.hand) : null;
  }
}
