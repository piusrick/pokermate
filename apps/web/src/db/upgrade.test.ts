import type { ReviewedHand } from '@pokermate/stats';
import { reviewAll, runReviewJob, type ReviewJob } from '../stats/review';
import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { PokerMateDB, setDatabase } from './database';
import { freshGame, playHands } from '../test-utils';
import { useGame } from '../game/store';
import { defaultSetup, HERO_SEAT } from '../game/setup';
import { legalActions } from '@pokermate/engine';
import { STARTER_PACK } from '../drills/packs';
import { DEFAULT_PREFERENCES, fromRecord } from '../settings/store';

describe('database', () => {
  it('database upgrade from version 1 to 2 keeps every hand and session', async () => {
    // Make real hands with the current code, then copy them into a version-1 database.
    const source = freshGame();
    const g = () => useGame.getState();
    await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    for (let i = 0; i < 3; i++) {
      while (g().hand!.status === 'betting' && g().hand!.toAct === HERO_SEAT) {
        await g().act(legalActions(g().hand!)!.canCheck ? { type: 'check' } : { type: 'fold' });
      }
      await g().nextHand();
    }
    const hands = (await source.hands.toArray()).map((h) => {
      const v1: Partial<typeof h> = { ...h };
      delete v1.heroPosition;
      return v1;
    });
    const sessions = await source.sessions.toArray();
    expect(hands.length).toBe(3);

    const name = `upgrade-${Math.random()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      sessions: 'id, startedAt',
      hands: 'id, sessionId, startedAt, flaggedKey, *tags',
      settings: 'id',
      current: 'id',
    });
    await v1.table('hands').bulkPut(hands);
    await v1.table('sessions').bulkPut(sessions);
    v1.close();

    const v2 = new PokerMateDB(name);
    const upgraded = await v2.hands.toArray();
    expect(upgraded).toHaveLength(3);
    expect(await v2.sessions.count()).toBe(sessions.length);
    for (const h of upgraded) {
      expect(h.heroPosition).toBeTruthy();
      const before = hands.find((x) => x.id === h.id)!;
      expect({ ...h, heroPosition: undefined }).toEqual({ ...before, heroPosition: undefined });
    }
    expect(
      await v2.hands.where('heroPosition').equals(upgraded[0]!.heroPosition!).count(),
    ).toBeGreaterThan(0);
    v2.close();
  });
  it('database upgrade from version 2 to 3 keeps every hand and session', async () => {
    const source = freshGame();
    const g = () => useGame.getState();
    await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    for (let i = 0; i < 3; i++) {
      while (g().hand!.status === 'betting' && g().hand!.toAct === HERO_SEAT) {
        await g().act(legalActions(g().hand!)!.canCheck ? { type: 'check' } : { type: 'fold' });
      }
      await g().nextHand();
    }
    const hands = await source.hands.toArray();
    const sessions = await source.sessions.toArray();
    const settings = { id: 'settings', schemaVersion: 2, language: 'zh-Hant' };

    const name = `upgrade3-${Math.random()}`;
    const v2 = new Dexie(name);
    v2.version(2).stores({
      sessions: 'id, startedAt',
      hands: 'id, sessionId, startedAt, flaggedKey, *tags, heroPosition',
      settings: 'id',
      current: 'id',
    });
    await v2.table('hands').bulkPut(hands);
    await v2.table('sessions').bulkPut(sessions);
    await v2.table('settings').put(settings);
    v2.close();

    const v3 = new PokerMateDB(name);
    expect(await v3.hands.toArray()).toEqual(hands);
    expect(await v3.sessions.toArray()).toEqual(sessions);
    expect(await v3.settings.get('settings')).toEqual(settings);
    expect(await v3.drillAttempts.count()).toBe(0);
    expect(await v3.reviewQueue.count()).toBe(0);
    expect(await v3.ranges.count()).toBe(0);
    expect(v3.verno).toBeGreaterThanOrEqual(3);
    v3.close();
  });
  it('database upgrade from version 3 to 4 keeps every hand, drill answer and pack', async () => {
    const source = freshGame();
    const g = () => useGame.getState();
    await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    for (let i = 0; i < 3; i++) {
      while (g().hand!.status === 'betting' && g().hand!.toAct === HERO_SEAT) {
        await g().act(legalActions(g().hand!)!.canCheck ? { type: 'check' } : { type: 'fold' });
      }
      await g().nextHand();
    }
    const hands = await source.hands.toArray();
    const sessions = await source.sessions.toArray();
    const settings = {
      id: 'settings',
      schemaVersion: 3,
      language: 'zh-Hans',
      coachMode: 'review',
      coachPackId: 'mine',
    };
    const attempt = {
      id: 'a1',
      drill: 'outs',
      promptRef: 'outs|x',
      answer: 9,
      correct: true,
      result: 'right',
      msTaken: 1200,
      at: '2026-12-10T01:00:00.000Z',
      runId: 'r1',
      mode: 'practice',
    };
    const review = {
      id: 'rfi-UTG|A5o',
      drill: 'preflop',
      promptRef: 'rfi-UTG|A5o',
      dueAt: 5,
      streak: 0,
    };
    const pack = { ...STARTER_PACK, id: 'mine', name: 'Mine', source: 'owner', updatedAt: 'x' };

    const name = `upgrade4-${Math.random()}`;
    const v3 = new Dexie(name);
    v3.version(3).stores({
      sessions: 'id, startedAt',
      hands: 'id, sessionId, startedAt, flaggedKey, *tags, heroPosition',
      settings: 'id',
      current: 'id',
      ranges: 'id',
      drillAttempts: 'id, drill, at, result, runId',
      reviewQueue: 'id, dueAt, drill',
    });
    await v3.table('hands').bulkPut(hands);
    await v3.table('sessions').bulkPut(sessions);
    await v3.table('settings').put(settings);
    await v3.table('drillAttempts').put(attempt);
    await v3.table('reviewQueue').put(review);
    await v3.table('ranges').put(pack);
    v3.close();

    const v4 = new PokerMateDB(name);
    expect(await v4.hands.toArray()).toEqual(hands);
    expect(await v4.sessions.toArray()).toEqual(sessions);
    expect(await v4.settings.get('settings')).toEqual(settings);
    expect(await v4.drillAttempts.toArray()).toEqual([attempt]);
    expect(await v4.reviewQueue.toArray()).toEqual([review]);
    expect(await v4.ranges.toArray()).toEqual([pack]);
    expect(v4.verno).toBeGreaterThanOrEqual(4);
    // Settings saved before version 4 read as the defaults.
    expect(fromRecord(await v4.settings.get('settings'))).toEqual(DEFAULT_PREFERENCES);
    v4.close();
  });

  it('the database upgrade keeps every hand; old hands are analysed once', async () => {
    freshGame();
    const hands = await playHands(4);
    const name = `upgrade5-${Math.random()}`;
    const v4 = new Dexie(name);
    v4.version(4).stores({
      sessions: 'id, startedAt',
      hands: 'id, sessionId, startedAt, flaggedKey, *tags, heroPosition',
      settings: 'id',
      current: 'id',
      ranges: 'id',
      drillAttempts: 'id, drill, at, result, runId',
      reviewQueue: 'id, dueAt, drill',
    });
    // Hands from before My leaks have no coach mode.
    const old = hands.map(({ coachModes: _m, ...h }) => (void _m, h));
    await v4.table('hands').bulkPut(old);
    v4.close();

    const v5 = new PokerMateDB(name);
    setDatabase(v5);
    expect(await v5.hands.orderBy('startedAt').toArray()).toEqual(old);
    expect(await v5.handReviews.count()).toBe(0);
    const judged: string[] = [];
    const runner = {
      run: (job: ReviewJob) => {
        judged.push(...job.hands.map((h) => h.id));
        return Promise.resolve(runReviewJob(job));
      },
      stop: () => undefined,
    };
    const run = async (pack = STARTER_PACK) => {
      let last: ReviewedHand[] = [];
      await reviewAll(old, pack, runner, (done) => {
        last = done;
        return true;
      });
      return last;
    };
    const first = await run();
    expect(first.map((h) => h.id)).toEqual(old.map((h) => h.id));
    expect([...judged].sort()).toEqual(old.map((h) => h.id).sort());
    // A second visit reads the saved results.
    expect(await run()).toEqual(first);
    expect(judged).toHaveLength(4);
    // Edited ranges mean a new look at every hand.
    await run({ ...STARTER_PACK, charts: STARTER_PACK.charts.slice(1) });
    expect(judged).toHaveLength(8);
    v5.close();
  });
});
