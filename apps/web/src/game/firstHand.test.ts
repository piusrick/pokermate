import { beforeEach, describe, expect, it } from 'vitest';
import { freshGame } from '../test-utils';
import { defaultSetup, HERO_SEAT } from './setup';
import { dealFirstHand, setGameDeps, useGame } from './store';

describe('starting a game', () => {
  beforeEach(() => freshGame());

  it('opens the table as soon as the cards are dealt, without waiting for the bots', async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    setGameDeps({ wait: () => held });
    await dealFirstHand({ ...defaultSetup(6), botDelayMs: 800 });
    const { hand, status } = useGame.getState();
    expect(status).toBe('playing');
    expect(hand!.actions).toHaveLength(0);
    expect(hand!.toAct).not.toBe(HERO_SEAT);
    release();
  });

  it('reports a game that cannot start', async () => {
    setGameDeps({
      seed: () => {
        throw new Error('no random numbers');
      },
    });
    await expect(dealFirstHand(defaultSetup(6))).rejects.toThrow('no random numbers');
  });
});
