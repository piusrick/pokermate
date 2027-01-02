import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { oddsAnswer, type OddsQuestion } from '@pokermate/trainer';
import { db } from '../db/database';
import { Home } from '../screens/Home';
import { OddsDrill } from '../screens/OddsDrill';
import { freshGame, renderWithApp } from '../test-utils';
import { setDrillDeps } from './deps';
import { dueOddsMistakes, forHome, homeMistakes, ODDS_QUEUE, startOfDay } from './mistakes';
import { saveOddsAnswer } from './odds';

const potOdds: OddsQuestion = { drill: 'potOdds', pot: 1000, bet: 500 };
// Local times: 10:00 on 10/12/2026, and the next morning.
const day1 = new Date(2026, 11, 10, 10, 0, 0);
const day2 = new Date(2026, 11, 11, 8, 0, 0);

async function answer(q: OddsQuestion, value: number | null, at: Date) {
  return saveOddsAnswer({
    question: q,
    answer: value,
    msTaken: 1000,
    runId: 'r',
    mode: 'quick20',
    coachMode: 'always',
    now: at,
    id: `${at.getTime()}-${Math.random()}`,
  });
}

describe('mistakes queue', () => {
  beforeEach(() => {
    freshGame();
  });

  it('odds-drill mistakes join the Mistakes Only queue', async () => {
    expect((await answer(potOdds, 99, day1)).correct).toBe(false);
    const queued = await db().reviewQueue.where('drill').equals(ODDS_QUEUE).toArray();
    expect(queued).toHaveLength(1);
    expect(JSON.parse(queued[0]!.promptRef)).toEqual(potOdds);
    expect(await dueOddsMistakes(day1.getTime() + 2 * 60_000)).toEqual([potOdds]);
    // Answer it in Mistakes Only: three right answers in a row clear it.
    setDrillDeps({ now: () => new Date(day1.getTime() + 2 * 60_000) });
    renderWithApp(<OddsDrill />, '/drills/odds?mode=mistakes');
    await waitFor(() =>
      expect(screen.getByTestId('odds-due').textContent).toBe('1 question due again now.'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.change(await screen.findByRole('spinbutton'), {
      target: { value: String(oddsAnswer(potOdds).expected) },
    });
    fireEvent.click(screen.getByRole('button', { name: /Check answer/ }));
    await waitFor(async () => expect((await db().reviewQueue.toArray())[0]?.streak).toBe(1));
    // A right answer to a question that was never missed adds nothing.
    await answer({ drill: 'potOdds', pot: 900, bet: 300 }, 25, day1);
    expect(await db().reviewQueue.count()).toBe(1);
  });

  it('Home shows the mistakes reminder from the next day on', async () => {
    await answer(potOdds, 99, day1);
    const items = await db().reviewQueue.toArray();
    // Due a minute after the miss, but Home waits until the next day.
    expect(forHome(items, day1.getTime() + 5 * 60_000)).toHaveLength(0);
    expect(forHome(items, day2.getTime())).toHaveLength(1);
    expect(startOfDay(day2.getTime())).toBe(new Date(2026, 11, 11).getTime());
    expect(await homeMistakes(day2.getTime())).toEqual({ preflop: 0, postflop: 0, odds: 1 });
    // A scheduled review (after a right answer) shows as soon as it is due.
    expect(
      forHome(
        [{ ...items[0]!, streak: 1, dueAt: day1.getTime() + 60_000 }],
        day1.getTime() + 120_000,
      ),
    ).toHaveLength(1);
    renderWithApp(<Home />, '/');
    // Today (the real clock) is after day 2, so the link shows.
    expect((await screen.findByTestId('home-odds-mistakes')).getAttribute('href')).toBe(
      '/drills/odds?mode=mistakes',
    );
  });
});
