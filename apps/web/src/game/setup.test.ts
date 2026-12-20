import { describe, expect, it } from 'vitest';
import { PROFILE_IDS } from '@pokermate/bots';
import { seededRng } from '@pokermate/engine';
import { defaultSetup, normalizeSetup, resolveBots } from './setup';

describe('play setup', () => {
  it('Play setup limits stack depth to 20bb to 200bb and defaults to 100bb', () => {
    const d = defaultSetup();
    expect(d.stackBb).toBe(100);
    expect(normalizeSetup({ ...d, stackBb: 5 }).stackBb).toBe(20);
    expect(normalizeSetup({ ...d, stackBb: 500 }).stackBb).toBe(200);
    expect(normalizeSetup({ ...d, botDelayMs: 9000 }).botDelayMs).toBe(2000);
  });

  it('random mix gives each bot seat a profile', () => {
    const setup = normalizeSetup({ ...defaultSetup(), tableSize: 10, bots: ['nit'] });
    expect(setup.bots).toHaveLength(9);
    const bots = resolveBots(setup, seededRng('00000000000000000000000000000001'));
    expect(bots).toHaveLength(9);
    expect(bots[0]).toBe('nit');
    for (const b of bots) expect(PROFILE_IDS).toContain(b);
  });
});
