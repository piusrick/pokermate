import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { applyAction, createHand, playerView, type HandState } from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import chatter from '../../../../data/table/chatter.json';
import botNames from '../../../../data/table/bot-names.json';
import { pickBotNames } from '../game/setup';
import { seededRng } from '@pokermate/engine';
import { freshGame, renderWithApp } from '../test-utils';
import { useGame } from '../game/store';
import { defaultSetup } from '../game/setup';
import { TableView } from './TableView';
import {
  hashUnit,
  remarkKey,
  resultRemark,
  talkChance,
  useBotRemark,
  useDealerLine,
} from './chatter';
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
  return (
    <TableView
      view={playerView(hand, 0)}
      tableSize={3}
      botProfiles={{}}
      thinking={false}
      dealer={{ line: useDealerLine(hand, undefined) }}
    />
  );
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

  it('quiet styles talk less than chatty ones', () => {
    expect(talkChance('nit')).toBeLessThan(talkChance('regular'));
    expect(talkChance('regular')).toBeLessThan(talkChance('maniac'));
    expect(talkChance(undefined)).toBe(chatter.chance);
  });

  it('after a big showdown a losing bot may moan about a bad beat, or compliment the hero', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      // Heads-up, both all in before the flop: the loser loses 100bb.
      let h = createHand(
        { tableSize: 2, buttonSeat: 0, seats: seats.slice(0, 2), smallBlind: 150, bigBlind: 300 },
        { seed: (i + 1).toString(16).padStart(32, '0') },
      );
      h = step(h, { type: 'allIn', to: 30_000 });
      h = step(h, { type: 'call', amount: 29_700 });
      const r = resultRemark(h, () => 'nit');
      if (!r) continue;
      const [, event, line] = r.key.split('.');
      seen.add(event!);
      expect((en.chat as Record<string, Record<string, string>>)[event!]![line!]).toBeTruthy();
      expect(r.seat).toBe(1);
      if (event === 'badBeat') expect(h.result!.netResult[1]).toBeLessThanOrEqual(-12_000);
      if (event === 'niceHand') expect(h.result!.netResult[0]).toBeGreaterThan(0);
      expect(resultRemark(h, () => 'nit')).toEqual(r);
    }
    expect(seen).toContain('badBeat');
    expect(seen).toContain('niceHand');
    expect(seen).toContain('win');
  });

  function RemarkFor({ hand }: { hand: HandState }) {
    const r = useBotRemark(hand);
    return <p data-testid="remark">{r ? `${r.seat}: ${r.text}` : ''}</p>;
  }

  it('a bot on a long think says so, and a bot on tilt says so when it raises', () => {
    const h = createHand(
      { tableSize: 3, buttonSeat: 2, seats, smallBlind: 150, bigBlind: 300 },
      { seed: '0123456789abcdef0123456789abcdef' },
    );
    useGame.setState({ botTank: 2 });
    renderWithApp(<RemarkFor hand={h} />);
    expect(Object.values(en.chat.tank)).toContain(
      screen.getByTestId('remark').textContent!.slice(3),
    );
    cleanup();
    useGame.setState({ botTank: null, botTilt: { 2: 4 } });
    const tiltLines = Object.values(en.chat.tilt);
    let spoke = 0;
    for (let i = 0; i < 40; i++) {
      const deal = createHand(
        { tableSize: 3, buttonSeat: 2, seats, smallBlind: 150, bigBlind: 300 },
        { seed: (i + 1).toString(16).padStart(32, 'a') },
      );
      const raised = step(deal, { type: 'raise', to: 750 });
      const key = remarkKey(raised, String(raised.actions.at(-1)!.seq), 'tilt', 1);
      expect(key).toMatch(/^chat\.tilt\./);
      renderWithApp(<RemarkFor hand={raised} />);
      const text = screen.getByTestId('remark').textContent!;
      if (text) {
        spoke++;
        expect(tiltLines).toContain(text.slice(3));
      }
      cleanup();
    }
    expect(spoke).toBeGreaterThan(0);
  });
});
