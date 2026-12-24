import { describe, expect, it } from 'vitest';
import { Harness, newKey, type TestConn } from './harness';

const DAY = 24 * 60 * 60 * 1000;

/** Call or check for whoever is to act. */
function passive(h: Harness, players: TestConn[]): void {
  const legal = h.room.legal()!;
  const who = h.actor(players);
  const action = legal.canCheck ? { type: 'check' } : { type: 'call', amount: legal.call!.amount };
  who.say({ t: 'act', handId: h.room.hand!.config.meta.id, action });
}

function playHand(h: Harness, players: TestConn[]): void {
  const id = h.room.hand!.config.meta.id;
  while (h.room.hand?.config.meta.id === id && h.room.hand.status === 'betting')
    passive(h, players);
  if (h.room.hand?.status === 'choosing') h.runIt(players, 1);
  h.clock.advance(0);
}

describe('room codes and joining', () => {
  it('a wrong code is refused', () => {
    const h = new Harness();
    h.create();
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code: 'ZZZZZZ', nickname: 'Eve' });
    expect(c.msgs).toEqual([{ t: 'error', code: 'badCode' }]);
  });

  it("a closed room's code is refused", () => {
    const h = new Harness();
    const { host, code } = h.create();
    host.say({ t: 'host', cmd: 'end' });
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Late' });
    expect(c.msgs).toEqual([{ t: 'error', code: 'badCode' }]);
  });

  it('after 5 wrong codes in a minute from one address, tries are blocked for a minute', () => {
    const h = new Harness();
    const { code } = h.create();
    const c = h.conn('10.0.0.66');
    for (let i = 0; i < 5; i++) c.say({ t: 'join', key: newKey(), code: 'WRONG2', nickname: 'X' });
    c.msgs = [];
    c.say({ t: 'join', key: newKey(), code, nickname: 'X' });
    expect(c.msgs).toEqual([{ t: 'error', code: 'rateLimited' }]);
    // Another address is not affected.
    const other = h.conn('10.0.0.67');
    other.say({ t: 'join', key: newKey(), code, nickname: 'Y' });
    expect(other.msgs).toEqual([{ t: 'waiting' }]);
    h.clock.advance(61_000);
    c.msgs = [];
    c.say({ t: 'join', key: newKey(), code, nickname: 'X' });
    expect(c.msgs).toEqual([{ t: 'waiting' }]);
  });

  it('a wrong room password is refused', () => {
    const h = new Harness();
    const { code } = h.create({}, 'secret');
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Amy', password: 'guess' });
    expect(c.msgs).toEqual([{ t: 'error', code: 'badPassword' }]);
    c.msgs = [];
    c.say({ t: 'join', key: newKey(), code, nickname: 'Amy', password: 'secret' });
    expect(c.msgs).toEqual([{ t: 'waiting' }]);
  });

  it('a join request gets no table, seat or hand data until the host approves', () => {
    const h = new Harness();
    const { host, code, players } = h.table(3);
    playHand(h, players);
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Amy' });
    c.say({ t: 'sit', seat: 3 });
    c.say({ t: 'history' });
    playHand(h, players);
    expect(c.msgs.map((m) => m.t)).toEqual(['waiting', 'error', 'error']);
    expect(host.last('room')!.requests.map((r) => r.nickname)).toEqual(['Amy']);
    const req = host.last('room')!.requests[0]!;
    host.say({ t: 'host', cmd: 'approveJoin', target: req.requestId });
    expect(c.msgs.map((m) => m.t)).toContain('room');
    expect(c.last('joined')).toBeTruthy();
  });

  it('a declined request gets nothing more, and its connection is closed', () => {
    const h = new Harness();
    const { host, code, players } = h.table(2);
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Amy' });
    const req = host.last('room')!.requests[0]!;
    host.say({ t: 'host', cmd: 'declineJoin', target: req.requestId });
    expect(c.msgs.map((m) => m.t)).toEqual(['waiting', 'declined']);
    expect(c.closed).toBe(true);
    playHand(h, players);
    expect(c.msgs.map((m) => m.t)).toEqual(['waiting', 'declined']);
    expect(host.last('room')!.requests).toEqual([]);
  });
});

describe('dealing and privacy', () => {
  it('showdown shows only the cards the rules show, and room history keeps no mucked cards', () => {
    const h = new Harness();
    const { players } = h.table(4);
    let showdowns = 0;
    for (let i = 0; i < 40; i++) {
      players.forEach((p) => h.watchForLeaks(p));
      playHand(h, players);
      const last = h.store.handsForPlayer(h.room.id, players[1]!.playerId!).at(-1)!;
      const seat = h.seatOf(players[1]!)!;
      const allowed = new Set([seat, ...(last.showdown?.shown ?? [])]);
      expect(
        Object.keys(last.holeCards)
          .map(Number)
          .every((s) => allowed.has(s)),
      ).toBe(true);
      expect(last.seed).toBe('');
      expect(last.burns).toEqual([]);
      if (last.showdown?.mucked.length) showdowns++;
      for (const p of players) expect(p.leaks).toEqual([]);
    }
    expect(showdowns).toBeGreaterThan(0);
  });

  it("refuses an action from a player whose turn it isn't, and for an old hand", () => {
    const h = new Harness();
    const { players } = h.table(3);
    const actor = h.actor(players);
    const other = players.find((p) => p !== actor)!;
    const handId = h.room.hand!.config.meta.id;
    other.say({ t: 'act', handId, action: { type: 'fold' } });
    expect(other.last('error')).toEqual({ t: 'error', code: 'notYourTurn' });
    actor.say({ t: 'act', handId: 'id-old', action: { type: 'fold' } });
    expect(actor.last('error')).toEqual({ t: 'error', code: 'oldHand' });
    actor.say({ t: 'act', handId, action: { type: 'raise', to: 1 } });
    expect(actor.last('error')).toEqual({ t: 'error', code: 'illegalAction' });
  });

  it('deals from the secure random source, not a seed', () => {
    const h = new Harness();
    const { players } = h.table(2);
    expect(h.room.hand!.seed).toBe('');
    // Two rooms set up the same way get different cards.
    const h2 = new Harness();
    h2.table(2);
    expect(h2.room.hand!.deck).not.toEqual(h.room.hand!.deck);
    playHand(h, players);
  });
});

describe('timers and seats', () => {
  it('a timeout checks when checking is legal, otherwise folds; two in a row sit the player out', () => {
    const h = new Harness({ betweenHandsMs: 0 });
    const { players } = h.table(3, { actionTimerSec: 30, timeBankSec: 0 });
    const first = h.actor(players);
    const seat = h.seatOf(first)!;
    h.clock.advance(30_000);
    const after = h.room.hand!.actions.at(-1)!;
    expect(after).toMatchObject({ seat, action: { type: 'fold' } });
    // Play on to a spot where the timed-out player... is folded; now time out the big blind's check.
    while (h.room.hand!.status === 'betting') {
      const legal = h.room.legal()!;
      if (legal.canCheck) {
        const s = legal.seat;
        h.clock.advance(30_000);
        expect(h.room.hand!.actions.at(-1)).toMatchObject({ seat: s, action: { type: 'check' } });
        break;
      }
      passive(h, players);
    }
    // Two timeouts in a row sit a player out.
    const h2 = new Harness();
    const t = h2.table(3, { timeBankSec: 0 });
    const victim = h2.actor(t.players);
    const vSeat = h2.seatOf(victim)!;
    h2.clock.advance(30_000);
    let guard = 0;
    while (
      h2.room.table.players.find((p) => p.seat === vSeat)!.status === 'active' &&
      guard++ < 50
    ) {
      if (h2.room.hand!.status === 'complete') {
        h2.clock.advance(0);
        continue;
      }
      if (h2.room.hand!.toAct === vSeat) h2.clock.advance(30_000);
      else passive(h2, t.players);
    }
    expect(h2.room.table.players.find((p) => p.seat === vSeat)!.status).toBe('sittingOut');
  });

  it('the time bank is used after the action timer and is not refilled', () => {
    const h = new Harness();
    const { players } = h.table(3, { actionTimerSec: 30, timeBankSec: 60 });
    const who = h.actor(players);
    const n = h.room.hand!.actions.length;
    h.clock.advance(30_000);
    expect(h.room.hand!.actions.length).toBe(n); // still thinking, now on the time bank
    expect(who.last('timer')).toMatchObject({ bank: true });
    h.clock.advance(20_000);
    passive(h, players); // acts with 40 s of bank left
    const left = [...h.room.members.values()].find((m) => m.conns.has(who))!.bankMs;
    expect(left).toBe(40_000);
  });

  it('a sitting-out player is skipped and posts no blinds; on return they wait for the big blind', () => {
    const h = new Harness();
    const { players } = h.table(4);
    const away = players[2]!;
    away.say({ t: 'sitOut' });
    playHand(h, players);
    for (let i = 0; i < 4; i++) {
      expect(h.room.hand!.players.some((p) => p.seat === 2)).toBe(false);
      playHand(h, players);
    }
    away.say({ t: 'back' });
    expect(h.room.table.players.find((p) => p.seat === 2)!.waitingForBigBlind).toBe(true);
    let dealtIn = false;
    for (let i = 0; i < 5 && !dealtIn; i++) {
      playHand(h, players);
      dealtIn = h.room.hand!.players.some((p) => p.seat === 2);
      if (dealtIn) expect(h.room.hand!.bbSeat).toBe(2);
    }
    expect(dealtIn).toBe(true);
  });

  it('mid-game joining follows the room rule: post a big blind to play at once', () => {
    const h = new Harness();
    const { host, code, players } = h.table(3, { tableSize: 6, joinRule: 'postBigBlind' });
    const { conn } = h.admit(host, code, 'Late');
    conn.say({ t: 'sit', seat: 4 });
    playHand(h, players);
    const hand = h.room.hand!;
    expect(hand.players.some((p) => p.seat === 4)).toBe(true);
    const posted = hand.posts.filter((p) => p.seat === 4);
    expect(posted.length).toBeGreaterThan(0);
  });

  it('disconnect and reconnect within the timer keeps the seat and cards, with no new approval', () => {
    const h = new Harness();
    const { code, players, keys } = h.table(3);
    const who = h.actor(players);
    const i = players.indexOf(who);
    const seat = h.seatOf(who)!;
    const cards = who.last('view')!.view.players.find((p) => p.seat === seat)!.holeCards;
    who.close();
    h.clock.advance(10_000);
    const back = h.conn();
    back.say({ t: 'resume', key: keys[i]!, code });
    expect(back.last('joined')).toBeTruthy();
    expect(back.msgs.some((m) => m.t === 'waiting')).toBe(false);
    const view = back.last('view')!.view;
    expect(view.players.find((p) => p.seat === seat)!.holeCards).toEqual(cards);
    expect(back.last('timer')).toMatchObject({ seat });
  });
});

describe('host controls', () => {
  it('only the host can start, pause, resume, end, remove and change blinds', () => {
    const h = new Harness();
    const { players } = h.table(3);
    for (const cmd of ['start', 'pause', 'resume', 'end', 'remove', 'setBlinds'] as const) {
      players[1]!.say({
        t: 'host',
        cmd,
        target: players[2]!.playerId!,
        blinds: { smallBlind: 1, bigBlind: 2 },
      });
      expect(players[1]!.last('error')).toEqual({ t: 'error', code: 'notHost' });
    }
    expect(h.room.status).toBe('running');
  });

  it('pause stops the timers, and resume restarts them', () => {
    const h = new Harness();
    const { host } = h.table(3, { timeBankSec: 0 });
    const n = h.room.hand!.actions.length;
    host.say({ t: 'host', cmd: 'pause' });
    h.clock.advance(10 * 60_000);
    expect(h.room.hand!.actions.length).toBe(n);
    host.say({ t: 'host', cmd: 'resume' });
    h.clock.advance(30_000);
    expect(h.room.hand!.actions.length).toBe(n + 1);
  });

  it('removing a player takes effect between hands, and their stack leaves the table', () => {
    const h = new Harness();
    const { host, players } = h.table(4);
    const gone = players[3]!;
    host.say({ t: 'host', cmd: 'remove', target: gone.playerId! });
    expect(gone.closed).toBe(false); // still in this hand
    playHand(h, players);
    expect(gone.closed).toBe(true);
    expect(gone.last('removed')).toBeTruthy();
    expect(h.room.table.players.some((p) => p.seat === 3)).toBe(false);
    const { onTable, bought } = h.room.chipsAccounted();
    expect(onTable).toBe(bought);
  });

  it('a blind change applies from the next hand', () => {
    const h = new Harness();
    const { host, players } = h.table(3);
    host.say({ t: 'host', cmd: 'setBlinds', blinds: { smallBlind: 200, bigBlind: 400 } });
    expect(h.room.hand!.bigBlind).toBe(300);
    expect(host.last('room')!.room.nextBlinds).toEqual({ smallBlind: 200, bigBlind: 400 });
    playHand(h, players);
    expect(h.room.hand!.bigBlind).toBe(400);
  });

  it('rebuy follows the rule: off, host approval or automatic', () => {
    for (const rule of ['off', 'hostApproval', 'auto'] as const) {
      const h = new Harness();
      const { host, players } = h.table(3, { rebuy: rule });
      // The host folds (or checks); the two guests shove and call until one of them busts.
      let guard = 0;
      while (h.room.table.players.every((p) => p.stack > 0) && guard++ < 300) {
        const legal = h.room.legal();
        if (!legal) {
          if (h.room.hand!.status === 'choosing') h.runIt(players, 1);
          h.clock.advance(0);
          continue;
        }
        const who = h.actor(players);
        const action =
          who === host
            ? legal.canCheck
              ? { type: 'check' }
              : { type: 'fold' }
            : legal.allIn
              ? { type: 'allIn', to: legal.allIn.to }
              : { type: 'call', amount: legal.call!.amount };
        who.say({ t: 'act', handId: h.room.hand!.config.meta.id, action });
      }
      const bust = players.find(
        (p) => h.room.table.players.find((x) => x.seat === h.seatOf(p))!.stack === 0,
      );
      if (rule === 'auto') {
        // Automatic: nobody stays on zero.
        expect(bust).toBeUndefined();
        continue;
      }
      expect(bust).toBeDefined();
      bust!.say({ t: 'rebuy' });
      if (rule === 'off') {
        expect(bust!.last('error')).toEqual({ t: 'error', code: 'rebuyOff' });
        continue;
      }
      expect(
        host.last('room')!.players.find((p) => p.playerId === bust!.playerId)!.rebuyRequested,
      ).toBe(true);
      host.say({ t: 'host', cmd: 'approveRebuy', target: bust!.playerId! });
      expect(h.room.table.players.find((p) => p.seat === h.seatOf(bust!))!.stack).toBe(30_000);
      // Everyone sees how many rebuys each player has had, and the end results keep the count.
      const info = (c: typeof host) =>
        c.last('room')!.players.find((p) => p.playerId === bust!.playerId)!;
      expect(info(host).rebuys).toBe(1);
      expect(info(bust!).rebuys).toBe(1);
      host.say({ t: 'host', cmd: 'end' });
      expect(host.last('summary')!.results.find((r) => r.playerId === bust!.playerId)!.rebuys).toBe(
        1,
      );
      const { onTable, bought } = h.room.chipsAccounted();
      expect(onTable).toBe(bought);
    }
  });

  it("the host's own rebuy needs no approval (the host is the one who approves)", () => {
    const h = new Harness();
    const { host, players } = h.table(2, { rebuy: 'hostApproval' });
    let guard = 0;
    while (h.room.table.players.every((p) => p.stack > 0) && guard++ < 200) {
      const legal = h.room.legal();
      if (!legal) {
        if (h.room.hand!.status === 'choosing') h.runIt(players, 1);
        h.clock.advance(0);
        continue;
      }
      const action = legal.allIn
        ? { type: 'allIn', to: legal.allIn.to }
        : { type: 'call', amount: legal.call!.amount };
      h.actor(players).say({ t: 'act', handId: h.room.hand!.config.meta.id, action });
    }
    const hostSeat = h.seatOf(host);
    const hostBust = h.room.table.players.find((p) => p.seat === hostSeat)!.stack === 0;
    const bust = hostBust ? host : players.find((p) => p !== host)!;
    bust.say({ t: 'rebuy' });
    const stack = h.room.table.players.find((p) => p.seat === h.seatOf(bust))!.stack;
    // A busted host is topped up at once; a busted guest still waits for the host.
    expect(stack).toBe(hostBust ? 30_000 : 0);
    if (!hostBust) {
      host.say({ t: 'host', cmd: 'approveRebuy', target: bust.playerId! });
      expect(h.room.table.players.find((p) => p.seat === h.seatOf(bust))!.stack).toBe(30_000);
    }
  });

  it('ending the game shows everyone the chip ledger: rebuys, chips in, final stack, net in chips and bb', () => {
    const h = new Harness();
    const { host, players } = h.table(3);
    for (let i = 0; i < 5; i++) playHand(h, players);
    const stacks = new Map(
      players.map((p) => [
        p.playerId,
        h.room.table.players.find((x) => x.seat === h.seatOf(p))!.stack,
      ]),
    );
    host.say({ t: 'host', cmd: 'end' });
    for (const p of players) {
      const s = p.last('summary')!;
      expect(s.results).toHaveLength(3);
      expect(Object.keys(s.results[0]!).sort()).toEqual([
        'bb',
        'chipsIn',
        'net',
        'nickname',
        'playerId',
        'rebuys',
        'stack',
      ]);
      for (const r of s.results) {
        expect(r.chipsIn).toBe((r.rebuys + 1) * 30_000);
        expect(r.stack).toBe(stacks.get(r.playerId));
        expect(r.net).toBe(r.stack - r.chipsIn);
        expect(r.bb).toBe(Math.round((r.net / 300) * 10) / 10);
      }
      // Chips only move between players.
      expect(s.results.reduce((a, r) => a + r.net, 0)).toBe(0);
    }
  });
});

describe('chat', () => {
  const texts = (c: TestConn) =>
    c.all('chat').map((m) => `${m.message.nickname}: ${m.message.text}`);

  it('a message reaches everyone in the room, with the name the server knows', () => {
    const h = new Harness();
    const { players } = h.table(3);
    players[1]!.say({ t: 'chat', text: ' hello  all ', nickname: 'Host', playerId: 'someone' });
    for (const p of players) expect(texts(p)).toEqual(['P1: hello all']);
    expect(players[0]!.last('chat')!.message.playerId).toBe(players[1]!.playerId);
  });

  it('someone still waiting for approval can neither read nor send chat', () => {
    const h = new Harness();
    const { host, code } = h.create();
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Amy' });
    host.say({ t: 'chat', text: 'who is Amy?' });
    c.say({ t: 'chat', text: 'let me in' });
    expect(c.msgs).toEqual([{ t: 'waiting' }, { t: 'error', code: 'notInRoom' }]);
    expect(texts(host)).toEqual(['Host: who is Amy?']);
  });

  it('a removed player gets no more chat and cannot send any', () => {
    const h = new Harness();
    const { host, code } = h.create();
    const { conn } = h.admit(host, code, 'Amy');
    host.say({ t: 'host', cmd: 'remove', target: conn.playerId });
    host.say({ t: 'chat', text: 'bye' });
    conn.say({ t: 'chat', text: 'hey' });
    expect(texts(conn)).toEqual([]);
    expect(texts(host)).toEqual(['Host: bye']);
  });

  it('more than 5 messages in 5 seconds are refused, for that player only', () => {
    const h = new Harness();
    const { players } = h.table(2);
    const [a, b] = players as [TestConn, TestConn];
    for (let i = 1; i <= 6; i++) a.say({ t: 'chat', text: `m${i}` });
    expect(texts(b)).toHaveLength(5);
    expect(a.last('error')).toEqual({ t: 'error', code: 'chatTooFast' });
    b.say({ t: 'chat', text: 'slow down' });
    expect(texts(a).at(-1)).toBe('P1: slow down');
    h.clock.advance(5000);
    a.say({ t: 'chat', text: 'sorry' });
    expect(texts(b).at(-1)).toBe('Host: sorry');
  });

  it('coming back, or being approved later, shows the last 50 messages', () => {
    const h = new Harness();
    const { host, code, hostKey } = h.create();
    for (let i = 1; i <= 60; i++) {
      host.say({ t: 'chat', text: `m${i}` });
      h.clock.advance(1000);
    }
    const again = h.conn();
    again.say({ t: 'resume', key: hostKey, code });
    const { conn } = h.admit(host, code, 'Amy');
    for (const c of [again, conn]) {
      const log = c.last('chatLog')!.messages.map((m) => m.text);
      expect(log).toHaveLength(50);
      expect([log[0], log.at(-1)]).toEqual(['m11', 'm60']);
    }
  });

  it('chat is never written to the database', () => {
    const h = new Harness();
    const { players } = h.table(2);
    players[1]!.say({ t: 'chat', text: 'secret-words' });
    playHand(h, players);
    expect(h.store.countHands()).toBe(1);
    // The whole database file: nicknames are in it, chat is not.
    const { db } = h.store as unknown as { db: { serialize(): Buffer } };
    const file = db.serialize().toString('latin1');
    expect(file).toContain('Host');
    expect(file).not.toContain('secret-words');
  });
});

describe('room life', () => {
  it('a room closes after the idle time and its code stops working', () => {
    const h = new Harness();
    const { host, code } = h.create({ idleCloseMin: 15 });
    h.clock.advance(14 * 60_000);
    h.manager.sweep();
    expect(h.manager.rooms.has(code)).toBe(true);
    h.clock.advance(2 * 60_000);
    h.manager.sweep();
    expect(h.manager.rooms.has(code)).toBe(false);
    expect(host.last('closed')).toBeTruthy();
    expect(host.closed).toBe(true);
    const c = h.conn('10.0.0.9');
    c.say({ t: 'join', key: newKey(), code, nickname: 'Late' });
    expect(c.msgs).toEqual([{ t: 'error', code: 'badCode' }]);
  });

  it("the daily clean-up deletes room hands older than the room's setting (30 to 90 days)", () => {
    const h = new Harness();
    const a = h.table(2, { historyDays: 30 });
    playHand(h, a.players);
    a.host.say({ t: 'host', cmd: 'end' });
    const roomA = h.store.countHands(h.room.id);
    // A second room in the same database keeps its hands 90 days.
    const settings = { ...h.room.settings, historyDays: 90 };
    h.store.saveRoom('room-b', 'BBBBBB', settings, h.clock.now());
    const hand = h.store.handsForPlayer(h.room.id, a.players[0]!.playerId!)[0]!;
    h.store.saveHand('room-b', { ...hand, id: 'hand-b' });
    h.store.closeRoom('room-b', h.clock.now());
    expect(roomA).toBeGreaterThan(0);
    h.clock.advance(29 * DAY);
    expect(h.store.cleanUp(h.clock.now())).toBe(0);
    h.clock.advance(2 * DAY);
    expect(h.store.cleanUp(h.clock.now())).toBe(roomA);
    expect(h.store.countHands('room-b')).toBe(1);
    h.clock.advance(60 * DAY);
    expect(h.store.cleanUp(h.clock.now())).toBe(1);
    expect(h.store.countHands()).toBe(0);
  });
});
