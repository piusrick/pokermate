import { describe, expect, it } from 'vitest';
import { createHand } from '../src/index';
import { createTable, nextHand, recordHand } from '../src/index';
import { play, setup } from './helpers';

describe('heads-up (Blinds and order of action, rule 2)', () => {
  it('heads-up: button posts the small blind and acts first preflop', () => {
    const s = setup({ stacks: [10000, 10000], button: 0 });
    expect(s.sbSeat).toBe(0);
    expect(s.bbSeat).toBe(1);
    expect(s.players[0]!.committed).toBe(50);
    expect(s.players[1]!.committed).toBe(100);
    expect(s.toAct).toBe(0);
  });

  it('heads-up: button acts last on the flop, turn and river', () => {
    let s = play(setup({ stacks: [10000, 10000], button: 0 }), 'c', 'x');
    for (const street of ['flop', 'turn', 'river']) {
      expect(s.street).toBe(street);
      expect(s.toAct).toBe(1);
      s = play(s, 'x');
      expect(s.toAct).toBe(0);
      s = play(s, 'x');
    }
    expect(s.status).toBe('complete');
  });

  it('heads-up: when a three-handed table drops to two, blinds and button follow the heads-up rule', () => {
    let table = createTable({
      tableSize: 3,
      firstButton: 0,
      players: [0, 1, 2].map((seat) => ({
        seat,
        name: `P${seat}`,
        stack: 10000,
        botProfileId: 'tag',
      })),
      bustRule: 'remove',
    });
    const h1 = nextHand(table)!;
    expect(h1.config.buttonSeat).toBe(0);
    table = recordHand(h1.table, { buttonSeat: 0, netResult: { 0: 10000, 1: 0, 2: -10000 } });
    expect(table.players.map((p) => p.seat)).toEqual([0, 1]);
    const h2 = nextHand(table)!;
    expect(h2.config.buttonSeat).toBe(1);
    const s = createHand(h2.config, { seed: '0123456789abcdef0123456789abcdef' });
    expect(s.sbSeat).toBe(1); // button posts the small blind
    expect(s.bbSeat).toBe(0);
    expect(s.toAct).toBe(1); // and acts first preflop
  });
});
