import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { PokerMateDB } from './database';
import { freshGame } from '../test-utils';
import { useGame } from '../game/store';
import { defaultSetup, HERO_SEAT } from '../game/setup';
import { legalActions } from '@pokermate/engine';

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
});
