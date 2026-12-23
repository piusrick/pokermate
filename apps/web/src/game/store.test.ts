import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '@pokermate/shared';
import { legalActions } from '@pokermate/engine';
import type { PokerMateDB } from '../db/database';
import { NO_WINS, winsAfterHand } from '@pokermate/bots';
import { freshGame } from '../test-utils';
import { decideNow, type BotRequest } from './botRunner';
import { defaultSetup, HERO_SEAT, type PlaySetup } from './setup';
import { setGameDeps, useGame } from './store';
import { summarise } from './summary';

const g = () => useGame.getState();
const setup = (patch: Partial<PlaySetup> = {}): PlaySetup => ({
  ...defaultSetup(6),
  botDelayMs: 0,
  ...patch,
});

/** Hero's simple strategy for tests: check when free, otherwise call (or fold every third decision). */
function heroAction(n: number): Action {
  const legal = legalActions(g().hand!)!;
  if (legal.canCheck) return { type: 'check' };
  if (n % 3 === 2) return { type: 'fold' };
  if (legal.call) return { type: 'call', amount: legal.call.amount };
  return { type: 'allIn', to: legal.allIn!.to };
}

async function playOut(onEach?: () => Promise<void>): Promise<void> {
  let n = 0;
  while (g().hand?.status === 'betting' && g().hand?.toAct === HERO_SEAT) {
    await g().act(heroAction(n++));
    await onEach?.();
  }
  expect(g().hand?.status).toBe('complete');
}

let database: PokerMateDB;

describe('game store', () => {
  beforeEach(() => {
    database = freshGame();
  });

  it('the current hand is saved after every action and restored after a reload', async () => {
    await g().startSession(setup());
    const check = async () => {
      const saved = await database.current.get('current');
      expect(saved?.hand).toEqual(g().hand);
      expect(saved?.table).toEqual(g().table);
    };
    await check();
    // Act once (if the hand is still going), then "reload": wipe memory and resume from storage.
    if (g().hand!.status === 'betting') await g().act(heroAction(0));
    await check();
    const before = g().hand;
    g().reset();
    expect(g().hand).toBeNull();
    expect(await g().resume()).toBe(true);
    expect(g().hand).toEqual(before);
    await playOut(check);
  });

  it('finished hands are stored with their full history', async () => {
    await g().startSession(setup());
    await playOut();
    const hand = g().hand!;
    const stored = await database.hands.get(hand.config.meta.id);
    expect(stored).toBeDefined();
    expect(stored!.actions).toEqual(hand.actions);
    expect(stored!.board).toEqual(hand.board);
    expect(Object.keys(stored!.holeCards)).toHaveLength(6);
    expect(stored!.seed).toBe(hand.seed);
    expect(Object.values(stored!.netResult).reduce((a, b) => a + b, 0)).toBe(0);
    expect(stored!.sessionId).toBe(g().session!.id);
  });

  it('session summary: hands, net bb, bb/100, VPIP and PFR match the stored hands', async () => {
    await g().startSession(setup());
    let heroNet = 0;
    let voluntary = 0;
    for (let i = 0; i < 8; i++) {
      await playOut();
      const hand = g().hand!;
      heroNet += hand.result!.netResult[HERO_SEAT]!;
      const putMoneyIn = hand.actions.some(
        (a) =>
          a.seat === HERO_SEAT &&
          a.street === 'preflop' &&
          (a.action.type === 'call' || a.action.type === 'allIn'),
      );
      if (putMoneyIn) voluntary++;
      await g().nextHand();
    }
    const heroNetFromPanel = g().sessionStats.net;
    expect(g().sessionStats.hands).toBe(8);
    const id = (await g().endSession())!;
    // The ninth hand was dealt but never finished, so it is not stored.
    const s = summarise(await database.hands.where('sessionId').equals(id).toArray());
    const round1 = (x: number) => Math.round(x * 10) / 10;
    expect(s.hands).toBe(8);
    expect(s.netBb).toBe(round1(heroNet / 300));
    expect(s.bbPer100).toBe(round1((heroNet / 300 / 8) * 100));
    expect(s.vpip).toBe(round1((voluntary / 8) * 100));
    expect(s.pfr).toBe(0); // the test hero never raises
    expect(heroNet).toBe(heroNetFromPanel);
    expect((await database.sessions.get(id))!.endedAt).not.toBeNull();
    expect(await database.current.get('current')).toBeUndefined();
  });

  it("fast-forward skips bot delays until hero's next decision", async () => {
    const waits: number[] = [];
    setGameDeps({
      wait: (ms) => {
        waits.push(ms);
        // The player presses fast-forward while the first bot is thinking.
        g().setFastForward(true);
        return Promise.resolve();
      },
    });
    // Hero is the small blind: seats 2 to 5 act first preflop, then seat 0.
    await g().startSession(setup({ botDelayMs: 800 }));
    // One wait (the first bot's think, varied around 800 ms), then none.
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThan(0);
    expect(g().fastForward).toBe(false); // switched off again at hero's decision
    expect(g().hand!.toAct).toBe(HERO_SEAT);
  });

  it('flag for review marks the hand as flagged in storage', async () => {
    await g().startSession(setup());
    await g().toggleFlag();
    expect(g().handMeta!.flagged).toBe(true);
    await playOut();
    const id = g().hand!.config.meta.id;
    expect((await database.hands.get(id))!.flagged).toBe(true);
    expect(await database.hands.where('flaggedKey').equals(1).count()).toBe(1);
    await g().toggleFlag(); // unflag after the hand
    expect((await database.hands.get(id))!.flaggedKey).toBe(0);
  });

  it('replay this deal reruns the same seed', async () => {
    await g().startSession(setup());
    await playOut();
    const original = g().hand!;
    const tableAfter = g().table;
    await g().replayDeal();
    const replay = g().hand!;
    expect(g().handMeta!.isReplay).toBe(true);
    expect(replay.seed).toBe(original.seed);
    expect(replay.players.map((p) => p.hole)).toEqual(original.players.map((p) => p.hole));
    expect(replay.players.map((p) => p.startStack)).toEqual(
      original.players.map((p) => p.startStack),
    );
    await playOut();
    // Replays leave the table's stacks alone and are left out of the totals.
    expect(g().table).toEqual(tableAfter);
    const all = await database.hands.toArray();
    expect(all).toHaveLength(2);
    expect(summarise(all).hands).toBe(1);
  });

  it('ends the session when the hero busts with auto top-up off', async () => {
    await g().startSession(setup({ autoTopUp: false }));
    await playOut();
    useGame.setState({
      table: {
        ...g().table!,
        players: g().table!.players.map((p) => (p.seat === HERO_SEAT ? { ...p, stack: 0 } : p)),
      },
    });
    await g().nextHand();
    expect(g().status).toBe('ended');
  });

  it('tops the hero up before the next hand when auto top-up is on', async () => {
    await g().startSession(setup({ autoTopUp: true }));
    await playOut();
    useGame.setState({
      table: {
        ...g().table!,
        players: g().table!.players.map((p) => (p.seat === HERO_SEAT ? { ...p, stack: 1234 } : p)),
      },
    });
    await g().nextHand();
    const hero = g().hand!.players.find((p) => p.seat === HERO_SEAT)!;
    expect(hero.startStack).toBe(30_000);
  });

  it('reports a bot failure instead of freezing', async () => {
    setGameDeps({ runner: { decide: vi.fn().mockRejectedValue(new Error('boom')) } });
    await g().startSession(setup());
    expect(g().error).toBe('boom');
  });
});

describe('play from here', () => {
  beforeEach(() => {
    database = freshGame();
  });

  it('"Play from here" starts a practice hand at the chosen decision with the same cards', async () => {
    await g().startSession(setup());
    // Play until a hand where the hero acted at least once.
    let stored;
    for (let i = 0; i < 20 && !stored; i++) {
      await playOut();
      const id = g().hand!.config.meta.id;
      const h = (await database.hands.get(id))!;
      if (h.actions.some((a) => a.seat === HERO_SEAT)) stored = h;
      await g().nextHand();
    }
    expect(stored).toBeDefined();
    // Finish the hand in progress first.
    await playOut();
    const step = stored!.actions.findIndex((a) => a.seat === HERO_SEAT);
    const tableBefore = g().table;
    expect(await g().playFromHere(stored!, step)).toBe(true);
    const h = g().hand!;
    expect(g().handMeta).toMatchObject({ isReplay: true, practiceKind: 'playFromHere' });
    expect(h.toAct).toBe(HERO_SEAT);
    expect(h.actions).toEqual(stored!.actions.slice(0, step));
    expect(h.players.map((p) => p.hole)).toEqual(
      stored!.seats.map((s) => stored!.holeCards[s.seat]),
    );
    await playOut();
    const saved = await database.hands.get(h.config.meta.id);
    expect(saved).toMatchObject({
      isReplay: true,
      practiceKind: 'playFromHere',
      tags: ['practice'],
    });
    expect(g().table).toEqual(tableBefore);
  });

  it('"Play from here" reopens the old table when that session has ended', async () => {
    await g().startSession(setup());
    let stored;
    for (let i = 0; i < 20 && !stored; i++) {
      await playOut();
      const h = (await database.hands.get(g().hand!.config.meta.id))!;
      if (h.actions.some((a) => a.seat === HERO_SEAT)) stored = h;
      await g().nextHand();
    }
    const oldSession = g().session!;
    await g().endSession();
    const step = stored!.actions.findIndex((a) => a.seat === HERO_SEAT);
    expect(await g().playFromHere(stored!, step)).toBe(true);
    expect(g().status).toBe('playing');
    expect(g().session!.id).not.toBe(oldSession.id);
    expect(g().session!.botNames).toEqual(oldSession.botNames);
    expect(g().session!.botProfiles).toEqual(oldSession.botProfiles);
    expect(g().session!.botForm).toEqual(oldSession.botForm);
  });
});

describe('bots act more like people', () => {
  beforeEach(() => {
    freshGame();
  });

  it('bots take varied thinking time around the chosen speed, and none at the fastest speed', async () => {
    const waits: number[] = [];
    setGameDeps({ wait: (ms) => (waits.push(ms), Promise.resolve()) });
    await g().startSession(setup({ botDelayMs: 800 }));
    for (let i = 0; i < 15; i++) {
      await playOut();
      await g().nextHand();
    }
    expect(waits.length).toBeGreaterThan(20);
    expect(new Set(waits).size).toBeGreaterThan(10);
    expect(Math.min(...waits)).toBeLessThan(800);
    expect(Math.max(...waits)).toBeGreaterThan(800);
    expect(Math.max(...waits)).toBeLessThanOrEqual(4000);
    expect(g().botTank).toBeNull();
    await g().endSession();
    waits.length = 0;
    await g().startSession(setup({ botDelayMs: 0 }));
    await playOut();
    expect(waits.every((ms) => ms === 0)).toBe(true);
  });

  it('a bot that loses 40bb or more in a hand is on tilt for the next 6 hands', async () => {
    await g().startSession(setup());
    let tiltSeen = false;
    for (let i = 0; i < 60; i++) {
      const before = { ...g().botTilt };
      await playOut();
      const net = g().hand!.result!.netResult;
      for (const p of g().hand!.players) {
        if (p.seat === HERO_SEAT) continue;
        const expected =
          (net[p.seat] ?? 0) <= -40 * 300 ? 6 : Math.max(0, (before[p.seat] ?? 0) - 1);
        expect(g().botTilt[p.seat]).toBe(expected);
        if (expected === 6) tiltSeen = true;
      }
      await g().nextHand();
    }
    expect(tiltSeen).toBe(true);
  });

  it('each bot draws its form for the session, which survives a reload and reaches its decisions', async () => {
    const seen: BotRequest[] = [];
    setGameDeps({
      runner: { decide: (r) => (seen.push(r), Promise.resolve(decideNow(r))) },
    });
    const drawn = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await g().startSession(setup());
      const form = g().session!.botForm!;
      expect(Object.keys(form)).toEqual(['1', '2', '3', '4', '5']);
      Object.values(form).forEach((f) => drawn.add(f));
      await playOut();
      await g().nextHand();
      expect(g().session!.botForm).toEqual(form);
      for (const r of seen) expect(r.mood?.form).toBe(form[r.view.seat]);
      if (i === 5) {
        g().reset();
        expect(await g().resume()).toBe(true);
        expect(g().session!.botForm).toEqual(form);
      } else {
        await playOut();
        await g().endSession();
      }
      seen.length = 0;
    }
    expect(drawn).toEqual(new Set(['off', 'normal', 'sharp']));
  });

  it('a bot on a winning run is more confident until it wears off, and replays do not count', async () => {
    const seen: BotRequest[] = [];
    setGameDeps({
      runner: { decide: (r) => (seen.push(r), Promise.resolve(decideNow(r))) },
    });
    await g().startSession(setup());
    let lifted = false;
    for (let i = 0; i < 80; i++) {
      const before = { ...g().botWins };
      await playOut();
      const net = g().hand!.result!.netResult;
      for (const p of g().hand!.players) {
        if (p.seat === HERO_SEAT) continue;
        const expected = winsAfterHand(before[p.seat] ?? NO_WINS, net[p.seat] ?? 0, 300);
        expect(g().botWins[p.seat]).toEqual(expected);
      }
      if (seen.some((r) => (r.mood?.confidence ?? 0) > 0)) lifted = true;
      if (i === 0) {
        const wins = g().botWins;
        await g().replayDeal();
        await playOut();
        expect(g().botWins).toEqual(wins);
      }
      seen.length = 0;
      await g().nextHand();
    }
    expect(lifted).toBe(true);
  });
});
