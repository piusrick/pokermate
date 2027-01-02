import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReviewedDecision } from '@pokermate/shared';
import { App } from '../App';
import { useCoachSettings } from '../coach/settings';
import { db, type DrillAttempt } from '../db/database';
import { STARTER_PACK } from '../drills/packs';
import type { StoredHand } from '../game/summary';
import { exportBackup, importBackup } from '../settings/backup';
import { freshGame, playHands, renderWithApp } from '../test-utils';
import { weakSpots } from './drillStats';
import { leakHands, reviewBasis } from './review';

beforeEach(() => {
  freshGame();
  useCoachSettings.setState({ mode: 'always', loaded: true });
});

const badCall = (costBb: number): ReviewedDecision => ({
  index: 3,
  street: 'river',
  position: 'BB',
  facing: 'bet',
  coach: 'fold',
  rule: 'foldNoOdds',
  accepted: ['fold'],
  played: 'call',
  costBb,
});

/** Stored hands whose review is already saved: a bad river call in each, costing 1bb, 2bb, ... */
async function handsWithLeak(
  n: number,
  patch: (h: StoredHand) => Partial<StoredHand> = () => ({}),
) {
  const [hand] = await playHands(1);
  const hands = Array.from({ length: n }, (_, i) => {
    const h = {
      ...hand!,
      id: `leak-${i}`,
      startedAt: `2026-12-02T00:${String(i).padStart(2, '0')}:00.000Z`,
    };
    return { ...h, ...patch(h) };
  });
  await db().hands.clear();
  await db().hands.bulkPut(hands);
  const basis = reviewBasis(STARTER_PACK);
  await db().handReviews.bulkPut(
    hands.map((h, i) => ({ id: h.id, basis, decisions: [badCall(i + 1)] })),
  );
  return hands;
}

const attempt = (i: number, patch: Partial<DrillAttempt>): DrillAttempt => ({
  id: `a${i}`,
  drill: 'preflop',
  promptRef: 'x',
  answer: 'fold',
  correct: false,
  result: 'wrong',
  msTaken: 1000,
  at: `2026-12-03T00:${String(i).padStart(2, '0')}:00.000Z`,
  runId: 'r',
  mode: 'endless',
  ...patch,
});

describe('My leaks', () => {
  it('shows the leak, its cost, the worst five hands and a matching drill', async () => {
    await handsWithLeak(12);
    renderWithApp(<App />, '/stats');
    const leak = await screen.findByTestId('leak-looseCallRiver');
    // 1 + 2 + ... + 12 = 78.
    expect(within(leak).getByTestId('leak-count').textContent).toBe(
      '12 of 12 times, about 78bb lost.',
    );
    const links = within(leak).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Hand 1 (12bb)',
      'Hand 2 (11bb)',
      'Hand 3 (10bb)',
      'Hand 4 (9bb)',
      'Hand 5 (8bb)',
      'Practise this',
    ]);
    expect(links[0]!.getAttribute('href')).toBe('/history/leak-11?step=3');
    expect(links[5]!.getAttribute('href')).toBe('/drills/postflop?topic=facingBet&street=river');
    fireEvent.click(links[0]!);
    expect(await screen.findByText(/^Step 3 of/)).toBeTruthy();
  });

  it('a winning hand with a bad call still counts as a leak', async () => {
    await handsWithLeak(12, (h) => ({ netResult: { ...h.netResult, [h.heroSeat]: 9000 } }));
    renderWithApp(<App />, '/stats');
    expect((await screen.findByTestId('leak-looseCallRiver')).textContent).toContain('12 of 12');
  });

  it('room, replay and practice hands are left out', async () => {
    const kinds: Partial<StoredHand>[] = [
      { mode: 'room' },
      { isReplay: true, practiceKind: 'replay' },
      { isReplay: true, practiceKind: 'playFromHere' },
      {},
    ];
    let i = 0;
    const hands = await handsWithLeak(12, () => kinds[i++ % 4]!);
    expect(leakHands(hands).map((h) => h.id)).toEqual(['leak-3', 'leak-7', 'leak-11']);
    renderWithApp(<App />, '/stats');
    await waitFor(() =>
      expect(screen.getByTestId('leak-summary').textContent).toMatch(/^3 hands, 3 decisions/),
    );
    expect(screen.queryByTestId('leak-looseCallRiver')).toBeNull();
    expect(screen.getByTestId('leaks-waiting').textContent).toContain('needs 7 more chances');
  });

  it('judges real hands in the background and saves the result', async () => {
    const hands = await playHands(6);
    renderWithApp(<App />, '/stats');
    await waitFor(() =>
      expect(screen.getByTestId('my-leaks').getAttribute('data-finished')).toBe('true'),
    );
    const saved = await db().handReviews.toArray();
    expect(saved.map((r) => r.id).sort()).toEqual(hands.map((h) => h.id).sort());
    expect(saved.flatMap((r) => r.decisions).length).toBeGreaterThan(5);
  });

  it('drill mistakes appear beside table leaks', async () => {
    await handsWithLeak(12);
    await db().drillAttempts.bulkPut(
      Array.from({ length: 12 }, (_, i) =>
        i % 2
          ? attempt(i, { drill: 'postflop', topics: ['bluffs'] })
          : attempt(i, { chartId: 'rfi-UTG' }),
      ).concat(
        Array.from({ length: 12 }, (_, i) =>
          attempt(20 + i, {
            chartId: 'rfi-UTG',
            ...(i < 9 ? { correct: true, result: 'right' as const } : {}),
          }),
        ),
      ),
    );
    renderWithApp(<App />, '/stats');
    await screen.findByTestId('leak-looseCallRiver');
    // Only 6 answers on bluffs so far, so just the chart is listed: 6 + 3 wrong of 18.
    const spots = screen.getByTestId('weak-spots');
    expect(spots.textContent).toContain('Folded to you in the UTG');
    expect(spots.textContent).toContain('(9 of 18 wrong)');
    expect(within(spots).getByRole('link').getAttribute('href')).toBe('/drills/preflop?group=open');
  });

  it('a spot leaves the drill list once the latest answers are right', () => {
    const wrong = Array.from({ length: 10 }, (_, i) => attempt(i, { chartId: 'rfi-UTG' }));
    const right = Array.from({ length: 50 }, (_, i) =>
      attempt(100 + i, { chartId: 'rfi-UTG', correct: true, result: 'right' }),
    );
    expect(weakSpots(wrong)).toMatchObject([{ key: 'rfi-UTG', wrong: 10, answered: 10 }]);
    expect(weakSpots([...wrong, ...right])).toEqual([]);
  });

  it('the coach mode is saved with each decision, and the page suggests the review mode', async () => {
    const hands = await playHands(3);
    for (const h of hands) {
      expect(Object.keys(h.coachModes ?? {})).toEqual(Object.keys(h.coachAdvice ?? {}));
      for (const m of Object.values(h.coachModes ?? {})) expect(m).toBe('always');
    }
    renderWithApp(<App />, '/stats');
    const note = await screen.findByTestId('coach-note');
    const n = hands.flatMap((h) => Object.values(h.coachModes ?? {})).length;
    expect(note.textContent).toContain(`${n} of ${n} recorded decisions`);
    fireEvent.click(within(note).getByRole('button', { name: 'Use Review after my action' }));
    expect(useCoachSettings.getState().mode).toBe('review');
    await waitFor(async () =>
      expect((await db().settings.get('settings'))?.coachMode).toBe('review'),
    );
  });

  it('the saved reviews stay out of a backup and are cleared by a restore', async () => {
    await handsWithLeak(3);
    const backup = await exportBackup();
    expect(Object.keys(backup.tables)).not.toContain('handReviews');
    await importBackup(backup);
    expect(await db().hands.count()).toBe(3);
    expect(await db().handReviews.count()).toBe(0);
  });
});
