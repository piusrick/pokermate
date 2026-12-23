import { describe, expect, it } from 'vitest';
import { parseClientMsg, RUN_CHOICE_SEC } from '@pokermate/protocol';
import { Harness, type HarnessOptions, type TestConn } from './harness';

const SEC = 1000;

/** Everyone goes all-in before the flop; the room then waits for the run choice. */
function allIn(n: number, o: HarnessOptions = {}) {
  const h = new Harness({ betweenHandsMs: 3000, ...o });
  const t = h.table(n, o.settings);
  t.players.forEach((p) => h.watchForLeaks(p));
  while (h.room.hand!.status === 'betting') {
    const legal = h.room.legal()!;
    const action = legal.allIn
      ? { type: 'allIn', to: legal.allIn.to }
      : { type: 'call', amount: legal.call!.amount };
    h.actor(t.players).say({ t: 'act', handId: h.room.hand!.config.meta.id, action });
  }
  expect(h.room.hand!.status).toBe('choosing');
  const handId = h.room.hand!.config.meta.id;
  const pick = (p: TestConn, runs: number) => p.say({ t: 'runs', handId, runs });
  const runs = () => h.room.hand!.result?.boards?.length ?? 1;
  return { h, ...t, handId, pick, runs };
}

describe('running it once, twice or three times', () => {
  it('everyone sees each pick, and the same pick from everyone is dealt at once', () => {
    const { h, players, pick, runs, handId } = allIn(2);
    const [a, b] = players as [TestConn, TestConn];
    expect(b.last('runs')).toEqual({
      t: 'runs',
      handId,
      deadline: h.clock.now() + RUN_CHOICE_SEC * SEC,
      picks: {},
    });
    pick(a, 3);
    expect(b.last('runs')!.picks).toEqual({ 0: 3 });
    expect(h.room.hand!.status).toBe('choosing');
    pick(b, 3);
    expect(h.room.hand!.status).toBe('complete');
    expect(runs()).toBe(3);
    expect(a.last('view')!.view.result!.boards).toHaveLength(3);
    const { onTable, bought } = h.room.chipsAccounted();
    expect(onTable).toBe(bought);
    expect([...a.leaks, ...b.leaks]).toEqual([]);
  });

  it('different picks can be changed until they agree', () => {
    const { h, players, pick, runs } = allIn(2);
    pick(players[0]!, 1);
    pick(players[1]!, 2);
    expect(h.room.hand!.status).toBe('choosing');
    pick(players[0]!, 2);
    expect(runs()).toBe(2);
    expect(h.room.hand!.status).toBe('complete');
  });

  it('when time is up the lowest pick counts', () => {
    const { h, players, pick, runs } = allIn(3);
    pick(players[0]!, 3);
    pick(players[1]!, 2);
    pick(players[2]!, 3);
    h.clock.advance(RUN_CHOICE_SEC * SEC - 1);
    expect(h.room.hand!.status).toBe('choosing');
    h.clock.advance(1);
    expect(h.room.hand!.status).toBe('complete');
    expect(runs()).toBe(2);
  });

  it('a player who does not pick, or has dropped, means once', () => {
    const { h, players, pick, runs } = allIn(2);
    pick(players[0]!, 3);
    players[1]!.close();
    h.clock.advance(RUN_CHOICE_SEC * SEC);
    expect(h.room.hand!.status).toBe('complete');
    expect(runs()).toBe(1);
  });

  it('only players still in this hand may pick, and only 1 to 3', () => {
    const h = new Harness();
    const { players, host, code } = h.table(3);
    const watcher = h.admit(host, code, 'Watcher').conn;
    const folder = h.actor(players);
    const handId = h.room.hand!.config.meta.id;
    folder.say({ t: 'act', handId, action: { type: 'fold' } });
    folder.say({ t: 'runs', handId, runs: 2 });
    expect(folder.last('error')).toEqual({ t: 'error', code: 'oldHand' }); // not all-in yet
    while (h.room.hand!.status === 'betting') {
      const legal = h.room.legal()!;
      const action = legal.allIn
        ? { type: 'allIn', to: legal.allIn.to }
        : { type: 'call', amount: legal.call!.amount };
      h.actor(players).say({ t: 'act', handId, action });
    }
    for (const c of [folder, watcher]) {
      c.say({ t: 'runs', handId, runs: 2 });
      expect(c.last('error')).toEqual({ t: 'error', code: 'notYourTurn' });
    }
    expect(watcher.last('runs')!.picks).toEqual({});
    for (const runs of [0, 4, 1.5, '2'])
      expect(parseClientMsg(JSON.stringify({ t: 'runs', handId, runs }))).toEqual({
        error: 'badMessage',
      });
  });

  it('a player who comes back sees the choice still open', () => {
    const { h, players, keys, code, pick, handId } = allIn(2);
    pick(players[0]!, 2);
    players[1]!.close();
    const again = h.conn();
    again.say({ t: 'resume', key: keys[1]!, code });
    expect(again.last('runs')).toMatchObject({ handId, picks: { 0: 2 } });
    pick(again, 2);
    expect(h.room.hand!.result!.boards).toHaveLength(2);
  });

  it('a pause stops the clock and keeps the picks', () => {
    const { h, host, players, pick, runs } = allIn(2);
    pick(players[1]!, 2);
    host.say({ t: 'host', cmd: 'pause' });
    pick(players[0]!, 2);
    expect(host.last('error')).toEqual({ t: 'error', code: 'notNow' });
    h.clock.advance(60 * SEC);
    expect(h.room.hand!.status).toBe('choosing');
    host.say({ t: 'host', cmd: 'resume' });
    expect(host.last('runs')!.picks).toEqual({ 1: 2 });
    pick(players[0]!, 2);
    expect(runs()).toBe(2);
  });

  it('a player removed during the choice leaves only after the hand', () => {
    const { h, host, players, pick } = allIn(2);
    host.say({ t: 'host', cmd: 'remove', target: players[1]!.playerId });
    expect(h.seatOf(players[1]!)).toBe(1);
    pick(players[0]!, 1);
    h.clock.advance(RUN_CHOICE_SEC * SEC);
    expect(players[1]!.last('removed')).toBeTruthy();
    const { onTable, bought } = h.room.chipsAccounted();
    expect(onTable).toBe(bought);
  });

  it('ending the game during the choice gives everyone their chips back', () => {
    const { h, host } = allIn(2);
    host.say({ t: 'host', cmd: 'end' });
    expect(host.last('summary')!.results.map((r) => r.net)).toEqual([0, 0]);
    h.clock.advance(60 * SEC);
  });

  it('the pause before the next hand is longer after more boards, and history keeps the boards', () => {
    const { h, players, pick, handId } = allIn(3);
    players.forEach((p) => pick(p, 2));
    const own = players[1]!.last('hand')!.history;
    expect(own.boards).toHaveLength(2);
    h.clock.advance(3000);
    expect(h.room.hand!.config.meta.id).toBe(handId);
  });

  it('automatic rebuys do not cut the pause short: the boards stay up before the next hand', () => {
    for (let i = 0; i < 5; i++) {
      const { h, players, pick, handId } = allIn(3, { settings: { rebuy: 'auto' } });
      players.forEach((p) => pick(p, 1));
      expect(h.room.hand!.config.meta.id).toBe(handId);
      expect(h.room.table.players.every((p) => p.stack > 0)).toBe(true);
      h.clock.advance(3000);
      expect(h.room.hand!.config.meta.id).not.toBe(handId);
    }
  });
});
