import { describe, expect, it } from 'vitest';
import type { RoomSettings } from '@pokermate/protocol';
import { Harness, type TestConn } from './harness';

const START = 30_000;

/** Set stacks between hands, as if earlier hands had gone that way. */
function setStacks(h: Harness, stacks: number[]): void {
  const table = h.room.table;
  h.room.table = {
    ...table,
    players: table.players.map((p) => ({ ...p, stack: stacks[p.seat] ?? p.stack })),
  };
}

/** A room not started yet, so nothing is dealt while the test looks at the stacks. */
function waitingRoom(stacks: number[], settings: Partial<RoomSettings> = {}) {
  const h = new Harness();
  const { host, code } = h.create({ tableSize: stacks.length, ...settings });
  const players: TestConn[] = [host];
  host.say({ t: 'sit', seat: 0 });
  for (let i = 1; i < stacks.length; i++) {
    const { conn } = h.admit(host, code, `P${i}`);
    conn.say({ t: 'sit', seat: i });
    players.push(conn);
  }
  setStacks(h, stacks);
  h.room.broadcastRoom();
  const stack = (seat: number) => h.room.table.players.find((p) => p.seat === seat)!.stack;
  const info = (seat: number) => host.last('room')!.players.find((p) => p.seat === seat)!;
  return { h, host, players, stack, info };
}

describe('rebuys of more than one starting stack', () => {
  it('a player may buy several starting stacks at once, up to the chip leader', () => {
    const { host, players, stack, info } = waitingRoom([10_000, 110_000, 0]);
    expect(host.last('room')!.room.maxRebuy).toBe(3); // 3 x 30,000 = 90,000; 4 would pass 110,000
    players[2]!.say({ t: 'rebuy', buyIns: 4 });
    expect(players[2]!.last('error')).toEqual({ t: 'error', code: 'rebuyTooBig' });
    expect(info(2).rebuyRequested).toBe(0);
    players[2]!.say({ t: 'rebuy', buyIns: 3 });
    expect(stack(2)).toBe(0); // waits for the host
    expect(info(2).rebuyRequested).toBe(3);
    host.say({ t: 'host', cmd: 'approveRebuy', target: players[2]!.playerId! });
    expect(stack(2)).toBe(3 * START);
    expect(info(2)).toMatchObject({ rebuyRequested: 0, rebuys: 3 });
  });

  it('exactly level with the chip leader is allowed', () => {
    const { host, players, stack } = waitingRoom([0, 60_000, 30_000]);
    expect(host.last('room')!.room.maxRebuy).toBe(2);
    host.say({ t: 'rebuy', buyIns: 2 }); // the host needs no approval
    expect(stack(0)).toBe(60_000);
    expect(players[1]!.last('room')!.players.find((p) => p.seat === 0)!.rebuys).toBe(2);
  });

  it('when the chip leader has less than one starting stack, one starting stack is still allowed', () => {
    const { host, stack } = waitingRoom([0, 20_000]);
    expect(host.last('room')!.room.maxRebuy).toBe(1);
    host.say({ t: 'rebuy', buyIns: 2 });
    expect(host.last('error')).toEqual({ t: 'error', code: 'rebuyTooBig' });
    host.say({ t: 'rebuy', buyIns: 1 });
    expect(stack(0)).toBe(START);
  });

  it('if the chip leader loses chips before the host approves, the rebuy is cut to the new limit', () => {
    const { h, host, players, stack, info } = waitingRoom([0, 95_000, 0]);
    players[2]!.say({ t: 'rebuy', buyIns: 3 });
    setStacks(h, [30_000, 65_000, 0]);
    h.room.broadcastRoom();
    expect(info(2).rebuyRequested).toBe(2); // the host approves the amount shown
    host.say({ t: 'host', cmd: 'approveRebuy', target: players[2]!.playerId! });
    expect(stack(2)).toBe(2 * START);
    expect(info(2).rebuys).toBe(2);
  });

  it('a player with chips left cannot rebuy when the host approves rebuys', () => {
    const { players, stack } = waitingRoom([30_000, 60_000]);
    players[1]!.say({ t: 'rebuy', buyIns: 1 });
    expect(players[1]!.last('error')).toEqual({ t: 'error', code: 'notNow' });
    expect(stack(1)).toBe(60_000);
  });

  it('automatic rebuys give the number each player chose, within the limit, and chips add up', () => {
    const h = new Harness();
    const { host, players } = h.table(2, { rebuy: 'auto' });
    for (const p of players) p.say({ t: 'rebuy', buyIns: 5 });
    expect(host.last('room')!.players.map((p) => p.autoRebuy)).toEqual([5, 5]);
    let guard = 0;
    const rebuys = () => host.last('room')!.players.map((p) => p.rebuys);
    while (rebuys().every((r) => r === 0) && guard++ < 300) {
      const legal = h.room.legal();
      if (!legal) {
        if (h.room.hand!.status === 'choosing') h.runIt(players, 1);
        if (rebuys().some((r) => r > 0)) break;
        h.clock.advance(0);
        continue;
      }
      const action = legal.allIn
        ? { type: 'allIn', to: legal.allIn.to }
        : { type: 'call', amount: legal.call!.amount };
      h.actor(players).say({ t: 'act', handId: h.room.hand!.config.meta.id, action });
    }
    // The winner has 60,000, so five starting stacks become two.
    expect(rebuys().sort()).toEqual([0, 2]);
    expect(h.room.table.players.map((p) => p.stack)).toEqual([60_000, 60_000]);
    const { onTable, bought } = h.room.chipsAccounted();
    expect(onTable).toBe(bought);
  });
});

describe('time chips', () => {
  const chipsLeft = (c: TestConn, seat: number) =>
    c.last('room')!.players.find((p) => p.seat === seat)!.timeChipsLeft;

  /** The first hand of a three-player room, with whose turn it is. */
  function onTurn(settings: Partial<RoomSettings> = {}) {
    const h = new Harness();
    const { host, players } = h.table(3, settings);
    const who = h.actor(players);
    const handId = h.room.hand!.config.meta.id;
    return { h, host, players, who, seat: h.seatOf(who)!, handId, n: h.room.hand!.actions.length };
  }

  it('each player starts with 4; one adds 30 seconds to the time left, and everyone sees it', () => {
    const { h, players, who, seat, handId, n } = onTurn();
    expect([0, 1, 2].map((s) => chipsLeft(players[0]!, s))).toEqual([4, 4, 4]);
    h.clock.advance(20_000); // 10 s left
    who.say({ t: 'timeChip', handId });
    for (const p of players) {
      expect(p.last('timer')).toEqual({ t: 'timer', seat, deadline: h.clock.t + 40_000, chips: 1 });
      expect(chipsLeft(p, seat)).toBe(3);
    }
    h.clock.advance(39_999);
    expect(h.room.hand!.actions.length).toBe(n);
    h.clock.advance(1);
    expect(h.room.hand!.actions.at(-1)).toMatchObject({ seat, action: { type: 'fold' } });
  });

  it('several may be used on one turn, none come back, and a fifth is refused', () => {
    const { h, who, seat, handId, n } = onTurn();
    for (let i = 0; i < 4; i++) who.say({ t: 'timeChip', handId });
    expect(who.last('error')).toBeUndefined();
    who.say({ t: 'timeChip', handId });
    expect(who.last('error')).toEqual({ t: 'error', code: 'notNow' });
    h.clock.advance(149_999);
    expect(h.room.hand!.actions.length).toBe(n);
    h.clock.advance(1);
    expect(h.room.hand!.actions.length).toBe(n + 1);
    expect(chipsLeft(who, seat)).toBe(0);
  });

  it('chips are never used by themselves: with no tap, time runs out after the action timer', () => {
    const { h, who, seat, n } = onTurn();
    h.clock.advance(30_000);
    expect(h.room.hand!.actions.length).toBe(n + 1);
    expect(chipsLeft(who, seat)).toBe(4);
  });

  it('only the player whose turn it is can use one, in the current hand, while the game runs', () => {
    const { host, players, who, handId } = onTurn();
    const other = players.find((p) => p !== who)!;
    other.say({ t: 'timeChip', handId });
    expect(other.last('error')).toEqual({ t: 'error', code: 'notYourTurn' });
    who.say({ t: 'timeChip', handId: 'old-hand' });
    expect(who.last('error')).toEqual({ t: 'error', code: 'oldHand' });
    host.say({ t: 'host', cmd: 'pause' });
    who.say({ t: 'timeChip', handId });
    expect(who.last('error')).toEqual({ t: 'error', code: 'notNow' });
  });

  it('time bought with a chip survives a pause by the host', () => {
    const { h, host, who, handId, n } = onTurn();
    who.say({ t: 'timeChip', handId }); // 60 s
    h.clock.advance(5_000);
    host.say({ t: 'host', cmd: 'pause' });
    h.clock.advance(300_000);
    host.say({ t: 'host', cmd: 'resume' });
    expect(who.last('timer')).toMatchObject({ deadline: h.clock.t + 55_000, chips: 1 });
    h.clock.advance(54_999);
    expect(h.room.hand!.actions.length).toBe(n);
  });

  it('a player who reconnects still sees the longer time', () => {
    const { h, players, who, handId } = onTurn();
    who.say({ t: 'timeChip', handId });
    const member = [...h.room.members.values()].find((m) => m.conns.has(who))!;
    const again = h.conn();
    h.room.reattach(member, again);
    expect(again.last('timer')).toEqual(players[0]!.last('timer'));
  });

  it('the host can set another number, or none', () => {
    const { who, seat, handId } = onTurn({ timeChips: 0 });
    expect(chipsLeft(who, seat)).toBe(0);
    who.say({ t: 'timeChip', handId });
    expect(who.last('error')).toEqual({ t: 'error', code: 'notNow' });
  });
});
