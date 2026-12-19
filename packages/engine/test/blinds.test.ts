import { describe, expect, it } from 'vitest';
import { createTable, nextHand, recordHand } from '../src/index';
import { setup } from './helpers';

describe('blinds and button (Blinds and order of action, rule 1)', () => {
  it('small and big blinds are posted before any player acts', () => {
    const s = setup({ stacks: [10000, 10000, 10000, 10000], button: 0 });
    expect(s.actions).toEqual([]);
    expect(s.posts).toEqual([
      { seat: 1, kind: 'smallBlind', amount: 50 },
      { seat: 2, kind: 'bigBlind', amount: 100 },
    ]);
    expect(s.players.find((p) => p.seat === 1)!.stack).toBe(9950);
    expect(s.players.find((p) => p.seat === 2)!.stack).toBe(9900);
  });

  it('small blind is the first occupied seat left of the button and big blind the next', () => {
    const s = setup({ stacks: [10000, 0, 10000, 0, 10000, 10000], empty: [1, 3], button: 0 });
    expect(s.sbSeat).toBe(2);
    expect(s.bbSeat).toBe(4);
    expect(s.toAct).toBe(5);
  });

  it('button moves one occupied seat clockwise each hand', () => {
    let table = createTable({
      tableSize: 4,
      firstButton: 0,
      players: [0, 1, 2, 3].map((seat) => ({ seat, name: `P${seat}`, stack: 10000 })),
    });
    const buttons: number[] = [];
    for (let i = 0; i < 5; i++) {
      const h = nextHand(table)!;
      buttons.push(h.config.buttonSeat);
      table = recordHand(h.table, { buttonSeat: h.config.buttonSeat, netResult: {} });
    }
    expect(buttons).toEqual([0, 1, 2, 3, 0]);
  });

  it('a player with less than the blind posts all-in for what they have', () => {
    const s = setup({ stacks: [10000, 30, 70], button: 0 });
    expect(s.posts).toEqual([
      { seat: 1, kind: 'smallBlind', amount: 30 },
      { seat: 2, kind: 'bigBlind', amount: 70 },
    ]);
    expect(s.players.find((p) => p.seat === 1)!.allIn).toBe(true);
    expect(s.players.find((p) => p.seat === 2)!.allIn).toBe(true);
    // The amount to call is still a full big blind.
    expect(s.currentBet).toBe(100);
  });
});
