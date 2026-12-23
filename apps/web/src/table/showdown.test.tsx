import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { applyAction, arrangeDeck, createHand, playerView } from '@pokermate/engine';
import type { Action, Card } from '@pokermate/shared';
import { createI18n } from '../i18n';
import { resources } from '../allLocales';
import { renderWithApp } from '../test-utils';
import { handLabel, showdownHands, type ShownHand } from './showdown';
import { TableView } from './TableView';

const config = {
  tableSize: 3,
  buttonSeat: 2,
  seats: [0, 1, 2].map((seat) => ({
    seat,
    name: `p${seat}`,
    isHero: seat === 0,
    stack: 30_000,
  })),
  smallBlind: 150,
  bigBlind: 300,
};
const BOARD: Card[] = ['Ah', '8h', 'As', 'Qh', 'Ad'];
const table = (actions: Action[]) => {
  const deck = arrangeDeck(config, { 0: ['Jh', '5h'], 1: ['Jd', '4c'], 2: ['2c', '3d'] }, BOARD);
  return actions.reduce(
    (h, a) => {
      const r = applyAction(h, a);
      if (!r.ok) throw new Error(r.error.message);
      return r.state;
    },
    createHand(config, { deck }),
  );
};
const check: Action = { type: 'check' };
const toFlop: Action[] = [{ type: 'fold' }, { type: 'call', amount: 150 }, check];
const toShowdown: Action[] = [...toFlop, check, check, check, check, check, check];

describe('showdown', () => {
  afterEach(cleanup);

  it('names each shown hand and marks the five winning cards', () => {
    const s = showdownHands(playerView(table(toShowdown), 0))!;
    expect(s.hands[0]!.category).toBe('flush');
    expect(s.hands[1]!.category).toBe('threeOfAKind');
    expect(s.hands[2]).toBeUndefined();
    expect([...s.winning].sort()).toEqual(['5h', '8h', 'Ah', 'Jh', 'Qh']);
  });

  it('says nothing before the showdown, after a fold-out, or about cards that were not shown', () => {
    expect(showdownHands(playerView(table(toFlop), 0))).toBeNull();
    expect(showdownHands(playerView(table([{ type: 'fold' }, { type: 'fold' }]), 0))).toBeNull();
    const view = playerView(table(toShowdown), 0);
    const hidden = {
      ...view,
      players: view.players.map((p) => (p.seat === 1 ? { ...p, holeCards: null } : p)),
    };
    expect(showdownHands(hidden)!.hands[1]).toBeUndefined();
  });

  it('the table shows the hand names and dims every card outside the winning hand', () => {
    renderWithApp(
      <TableView
        view={playerView(table(toShowdown), 0)}
        tableSize={3}
        botProfiles={{}}
        thinking={false}
      />,
    );
    expect(screen.getByTestId('hand-name-0').textContent).toBe('Flush, A high');
    expect(screen.getByTestId('hand-name-1').textContent).toBe('Three of a kind, AAA');
    expect(screen.queryByTestId('hand-name-2')).toBeNull();
    const dimmed = [...document.querySelectorAll('[data-card].brightness-60')].map((e) =>
      e.getAttribute('data-card'),
    );
    expect(dimmed.sort()).toEqual(['4c', 'Ad', 'As', 'Jd']);
  });

  it('labels in each language, with ranks on a computer and without on a phone', () => {
    const hand = (category: ShownHand['category'], cards: string): ShownHand => ({
      category,
      cards: cards.split(' ') as Card[],
    });
    const en = createI18n('en', resources).t;
    const zh = createI18n('zh-Hant', resources).t;
    const full = hand('fullHouse', 'Ts Th Td 8c 8d');
    expect(handLabel(en, full)).toBe('Full house, 10 over 8');
    expect(handLabel(en, full, true)).toBe('Full house');
    expect(handLabel(zh, full)).toBe('葫蘆，10 帶 8');
    expect(handLabel(en, hand('twoPair', 'As Ah Kd Kc 2d'))).toBe('Two pair, A and K');
    expect(handLabel(en, hand('straight', '5s 4h 3d 2c Ad'))).toBe('Straight, 5 high');
    expect(handLabel(en, hand('straightFlush', 'As Ks Qs Js Ts'))).toBe('Royal flush');
  });
});
