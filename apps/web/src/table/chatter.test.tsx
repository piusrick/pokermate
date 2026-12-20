import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { applyAction, createHand, type HandState } from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import chatter from '../../../../data/table/chatter.json';
import botNames from '../../../../data/table/bot-names.json';
import { pickBotNames } from '../game/setup';
import { seededRng } from '@pokermate/engine';
import { freshGame, renderWithApp } from '../test-utils';
import { useGame } from '../game/store';
import { defaultSetup } from '../game/setup';
import { Dealer } from './Dealer';
import { hashUnit, remarkKey, useDealerLine } from './chatter';
import { SessionPanel } from './SessionPanel';
import { EMPTY_COUNTS } from '@pokermate/stats';
import en from '../../../../locales/en/common.json';

const seats = [0, 1, 2].map((seat) => ({
  seat,
  name: `p${seat}`,
  isHero: seat === 0,
  stack: 30_000,
}));
const step = (s: HandState, a: Action) => {
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
};

function DealerFor({ hand }: { hand: HandState }) {
  return <Dealer line={useDealerLine(hand, undefined)} />;
}

describe('table talk', () => {
  beforeEach(() => freshGame());
  afterEach(cleanup);

  it('each bot gets a different name from data/table/bot-names.json', () => {
    const names = pickBotNames(9, seededRng('000000000000000000000000000000aa'));
    expect(new Set(names).size).toBe(9);
    for (const n of names) expect(botNames.names).toContain(n);
  });

  it('the dealer asks "Check or bet?" or names the amount to call on your turn', () => {
    // 3-handed, button 2: seat 2 acts first, hero (seat 0) is the small blind.
    let h = createHand(
      { tableSize: 3, buttonSeat: 2, seats, smallBlind: 150, bigBlind: 300 },
      { seed: '0123456789abcdef0123456789abcdef' },
    );
    h = step(h, { type: 'call', amount: 300 });
    renderWithApp(<DealerFor hand={h} />);
    expect(screen.getByTestId('dealer-line').textContent).toBe(
      'Your turn. Call 150, raise or fold?',
    );
    // Dealer Lin's portrait is decorative (empty alt text), so screen readers skip it.
    expect(screen.getByTestId('dealer-portrait').getAttribute('alt')).toBe('');
    cleanup();
    // Small blind completes, big blind checks: on the flop the hero (small blind) acts first.
    h = step(step(h, { type: 'call', amount: 150 }), { type: 'check' });
    expect(h.street).toBe('flop');
    renderWithApp(<DealerFor hand={h} />);
    expect(screen.getByTestId('dealer-line').textContent).toBe('Your turn. Check or bet?');
  });

  it('bot remarks are deterministic, follow the configured chance and exist in the locale files', () => {
    const h = createHand(
      { tableSize: 3, buttonSeat: 2, seats },
      { seed: 'fedcba9876543210fedcba9876543210' },
    );
    let talked = 0;
    for (let i = 0; i < 2000; i++) {
      const key = remarkKey(h, String(i), 'raise');
      expect(key).toBe(remarkKey(h, String(i), 'raise'));
      if (key) {
        talked++;
        const [, event, line] = key.split('.');
        expect((en.chat as Record<string, Record<string, string>>)[event!]![line!]).toBeTruthy();
      }
    }
    expect(talked / 2000).toBeGreaterThan(chatter.chance - 0.05);
    expect(talked / 2000).toBeLessThan(chatter.chance + 0.05);
    expect(hashUnit('a')).not.toBe(hashUnit('b'));
  });

  it('the session panel shows the running profit in chips and big blinds', () => {
    useGame.setState({
      session: { setup: defaultSetup() } as never,
      sessionStats: {
        hands: 4,
        net: 12_300,
        counts: { ...EMPTY_COUNTS, hands: 4, vpip: 2, pfr: 1, threeBetChances: 3, threeBets: 1 },
      },
    });
    renderWithApp(<SessionPanel bigBlind={300} />);
    expect(screen.getByTestId('session-profit').textContent).toBe('+12,300');
    expect(screen.getByTestId('session-hands').textContent).toBe('4');
    expect(screen.getByText('+41')).toBeTruthy();
    expect(screen.getByTestId('stat-vpip').textContent).toBe('50%');
    expect(screen.getByTestId('stat-threeBet').textContent).toBe('33.3%(3)');
    expect(screen.getByTestId('stat-steal').textContent).toBe('–(0)');
  });
});
