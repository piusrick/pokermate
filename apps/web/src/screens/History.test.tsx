import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { formatResult, formatWhen, heroNet, potOf } from '../history/filters';
import { cardText } from '../table/format';
import { freshGame, playHands, renderWithApp } from '../test-utils';

describe('History screen', () => {
  beforeEach(() => {
    freshGame();
  });

  it('history lists hands newest first with position, cards, board, pot and result', async () => {
    const hands = await playHands(5);
    renderWithApp(<App />, '/history');
    const rows = await screen.findAllByTestId('history-row');
    expect(rows).toHaveLength(5);
    const byId = new Map(hands.map((h) => [h.id, h]));
    let previous = '9999';
    rows.forEach((row) => {
      const href = within(row).getByRole('link', { name: 'Replay' }).getAttribute('href')!;
      const h = byId.get(href.replace('/history/', ''))!;
      expect(h.startedAt <= previous).toBe(true);
      previous = h.startedAt;
      const text = row.textContent ?? '';
      expect(text).toContain(formatWhen(h.startedAt));
      expect(text).toContain(h.heroPosition!);
      expect(within(row).getByTestId('history-cards').textContent).toBe(
        h.holeCards[h.heroSeat]!.map(cardText).join(' '),
      );
      if (h.board.length) expect(text).toContain(h.board.map(cardText).join(' '));
      expect(text).toContain(new Intl.NumberFormat('en').format(potOf(h)));
      expect(text).toContain(formatResult(heroNet(h), h.bigBlind, 'en'));
    });
    expect(screen.getByTestId('history-count').textContent).toBe('Showing 5 of 5 hands');
  });

  it('shows a friendly message when there are no hands yet', async () => {
    renderWithApp(<App />, '/history');
    expect(await screen.findByText(/No hands yet/)).toBeTruthy();
  });
});
