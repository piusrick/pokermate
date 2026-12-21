import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { luckLine, report, statLine } from '@pokermate/stats';
import { App } from '../App';
import { db } from '../db/database';
import { useGame } from '../game/store';
import { formatResult } from '../history/filters';
import { toPlayerHands } from '../stats/hands';
import { freshGame, playHands, renderWithApp } from '../test-utils';

const tile = (id: string) => screen.getByTestId(`stats-${id}`).textContent;
const pct = (v: number | null) => (v === null ? '–' : `${v}%`);

describe('Stats screen', () => {
  beforeEach(() => {
    freshGame();
  });

  it('stats screen: session and all-time views; position tabs', async () => {
    const first = await playHands(6);
    await useGame.getState().endSession();
    const second = await playHands(4);
    renderWithApp(<App />, '/stats');
    // Latest session by default.
    await screen.findByTestId('stats-hands');
    const session = statLine(report(toPlayerHands(second)).all);
    expect(tile('hands')).toBe('4');
    expect(tile('net')).toBe(formatResult(session.net, 300, 'en'));
    expect(tile('vpip')).toBe(pct(session.vpip));
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    const all = report(toPlayerHands([...first, ...second]));
    expect(tile('hands')).toBe('10');
    expect(tile('net')).toBe(formatResult(all.all.net, 300, 'en'));
    expect(tile('pfr')).toBe(pct(statLine(all.all).pfr));
    // One tab per position played, each showing that position's own numbers.
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs[0]).toBe('All');
    expect(tabs.slice(1).sort()).toEqual(Object.keys(all.byPosition).sort());
    for (const [pos, totals] of Object.entries(all.byPosition)) {
      fireEvent.click(screen.getByRole('tab', { name: pos }));
      expect(tile('hands')).toBe(String(totals.hands));
      expect(tile('net')).toBe(formatResult(totals.net, 300, 'en'));
    }
  });

  it('winnings chart points equal the running total of stored results', async () => {
    const hands = await playHands(8);
    renderWithApp(<App />, '/stats');
    const chart = await screen.findByTestId('winnings-chart');
    let running = 0;
    const expected = [0, ...hands.map((h) => (running += h.netResult[h.heroSeat] ?? 0))];
    expect(chart.getAttribute('data-points')).toBe(expected.join(','));
    expect(screen.getByTestId('chart-readout').textContent).toContain('After hand 8');
  });

  it('practice hands are left out unless the switch includes them', async () => {
    const [hand] = await playHands(3);
    await db().hands.put({ ...hand!, id: 'practice-1', isReplay: true, practiceKind: 'replay' });
    renderWithApp(<App />, '/stats');
    await screen.findByTestId('stats-hands');
    expect(tile('hands')).toBe('3');
    expect(screen.getByText(/Practice hands .* are left out/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Include practice hands'));
    expect(tile('hands')).toBe('4');
    expect(
      screen.getByTestId('winnings-chart').getAttribute('data-points')!.split(','),
    ).toHaveLength(5);
  });

  it('shows the leak finder and the all-in adjusted line beside the winnings', async () => {
    const hands = await playHands(6);
    renderWithApp(<App />, '/stats');
    const finder = await screen.findByTestId('leak-finder');
    // Six hands is under the 50-hand minimum: every target shows the sample instead of a flag.
    const rows = finder.querySelectorAll('li');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.getAttribute('data-status')).toBe('tooFew');
    expect(finder.textContent).toContain('6 of 50 hands needed');
    expect(screen.getByTestId('luck-line')).toBeTruthy();
    const luck = luckLine(toPlayerHands(hands));
    expect(screen.getByTestId('chart-luck').textContent).toContain(
      new Intl.NumberFormat('en').format(Math.abs(Math.round(luck.at(-1)!.adjusted))),
    );
  });
});
