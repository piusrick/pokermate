import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { gradeAnswer } from '@pokermate/trainer';
import { seededRng as engineRng } from '@pokermate/engine';
import { Route, Routes } from 'react-router';
import { useCoachSettings } from '../coach/settings';
import { db } from '../db/database';
import { DrillsHub } from '../screens/DrillsHub';
import { PreflopDrill } from '../screens/PreflopDrill';
import { freshGame, renderWithApp } from '../test-utils';
import { setDrillDeps } from './deps';
import { STARTER_PACK } from '../coach/advice';
import { promptRef, saveAnswer } from './preflop';

let ids = 0;
let clock = Date.parse('2026-12-20T09:00:00Z');

beforeEach(async () => {
  freshGame();
  ids = 0;
  clock = Date.parse('2026-12-20T09:00:00Z');
  setDrillDeps({
    rng: (() => {
      const r = engineRng('0123456789abcdef0123456789abcdef');
      return () => r.nextUint32() / 2 ** 32;
    })(),
    now: () => new Date((clock += 1000)),
    id: () => `id-${++ids}`,
  });
  useCoachSettings.setState({ mode: 'always', loaded: true });
});

function renderDrill(path = '/drills/preflop') {
  return renderWithApp(
    <Routes>
      <Route path="/drills" element={<DrillsHub />} />
      <Route path="/drills/preflop" element={<PreflopDrill />} />
    </Routes>,
    path,
  );
}

async function startDrill(mode = 'Quick 20') {
  fireEvent.click(await screen.findByRole('button', { name: mode }));
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  await screen.findByTestId('drill-spot');
}

/** Answer the current question with the first or the last button offered (a mix of right and wrong). */
async function answerOne(last: boolean) {
  const buttons = screen
    .getByRole('group', { name: 'Your action' })
    .querySelectorAll<HTMLButtonElement>('button');
  // Pressing F always folds; pick by key so the test does not depend on labels.
  const keys = [...buttons].map((b) => b.getAttribute('aria-keyshortcuts')!.toLowerCase());
  const key = last ? keys[keys.length - 1]! : keys[0]!;
  await act(async () => {
    fireEvent.keyDown(window, { key });
  });
  await screen.findByTestId('drill-feedback');
}

describe('preflop trainer screens', () => {
  it('preflop drill feedback shows the right action, frequencies and the highlighted grid', async () => {
    renderDrill();
    await startDrill();
    const hand = screen.getByTestId('drill-hand').getAttribute('data-hand')!;
    fireEvent.keyDown(window, { key: 'f' });
    await screen.findByTestId('drill-feedback');
    const attempt = (await db().drillAttempts.toArray())[0]!;
    const chart = STARTER_PACK.charts.find((c) => c.id === attempt.chartId)!;
    const graded = gradeAnswer(chart, hand, 'fold');
    expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe(String(graded.grade));
    const words = { fold: 'Fold', call: 'Call', raise: 'Raise', allIn: 'All-in' } as const;
    expect(screen.getByText(`Main play: ${words[graded.best]}`, { exact: false })).toBeTruthy();
    expect(screen.getByTestId('drill-freqs').textContent).toMatch(/\d+%/);
    const cell = screen.getByTestId('range-grid').querySelector('[data-highlight="true"]')!;
    expect(cell.getAttribute('data-hand')).toBe(hand);
    expect(screen.getByTestId('range-grid').querySelectorAll('td')).toHaveLength(169);
    // The coach explains the answer in Always show mode.
    expect(screen.getByTestId('coach-reason').textContent).toContain(chart.name);
  });

  it('Quick 20 ends after 20 answers; the accuracy shown matches the stored attempts', async () => {
    renderDrill();
    await startDrill();
    for (let i = 0; i < 20; i++) {
      await answerOne(i % 3 !== 0);
      fireEvent.click(screen.getByRole('button', { name: i === 19 ? /See results/ : /Next/ }));
      if (i < 19) await screen.findByTestId('drill-spot');
    }
    await screen.findByTestId('drill-result');
    const attempts = await db().drillAttempts.toArray();
    expect(attempts).toHaveLength(20);
    expect(new Set(attempts.map((a) => a.runId)).size).toBe(1);
    const right = attempts.filter((a) => a.correct === true).length;
    expect(screen.getByTestId('drill-asked').textContent).toBe('20');
    expect(screen.getByTestId('drill-correct').textContent).toBe(String(right));
    expect(screen.getByTestId('drill-accuracy').textContent).toBe(
      `${Math.round((right / 20) * 1000) / 10}%`,
    );
  }, 30_000);

  it('Timed mode counts running out of time as wrong', async () => {
    renderDrill();
    fireEvent.click(await screen.findByRole('button', { name: 'Timed' }));
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('drill-timer');
    await screen.findByTestId('drill-feedback', {}, { timeout: 6000 });
    expect(screen.getByTestId('drill-grade').textContent).toMatch(/Time's up/);
    const [a] = await db().drillAttempts.toArray();
    expect(a!.answer).toBeNull();
    expect(a!.correct).toBe(false);
  }, 15_000);

  it('a wrong answer joins the Mistakes Only queue; Mistakes Only serves only queued hands', async () => {
    const chart = STARTER_PACK.charts.find((c) => c.id === 'rfi-UTG')!;
    // AA is a pure raise: folding it is wrong; 72o is a pure fold.
    const base = {
      runId: 'r',
      mode: 'quick20' as const,
      packId: STARTER_PACK.id,
      coachMode: 'off',
      hinted: false,
      msTaken: 100,
    };
    const earlier = new Date(clock - 10 * 60_000);
    await saveAnswer({
      ...base,
      question: { chart, deal: { hand: 'AA', cards: ['As', 'Ah'] } },
      answer: 'fold',
      now: earlier,
      id: 'w1',
    });
    await saveAnswer({
      ...base,
      question: { chart, deal: { hand: '72o', cards: ['7s', '2h'] } },
      answer: 'fold',
      now: earlier,
      id: 'r1',
    });
    expect((await db().reviewQueue.toArray()).map((q) => q.id)).toEqual([
      promptRef('rfi-UTG', 'AA'),
    ]);

    renderDrill('/drills/preflop?mode=mistakes');
    await screen.findByText(/1 due now/);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('drill-spot');
    expect(screen.getByTestId('drill-hand').getAttribute('data-hand')).toBe('AA');
    expect(screen.getByTestId('drill-status').textContent).toContain('Question 1 of 1');
    fireEvent.keyDown(window, { key: 'r' });
    await screen.findByTestId('drill-feedback');
    expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /See results/ }));
    await screen.findByTestId('drill-result');
    // One right answer: still queued (streak 1), due again in 10 minutes.
    const [item] = await db().reviewQueue.toArray();
    expect(item!.streak).toBe(1);
  });

  it('Drills hub shows accuracy, last played and the Mistakes Only count', async () => {
    const chart = STARTER_PACK.charts.find((c) => c.id === 'rfi-BTN')!;
    const base = {
      runId: 'r',
      mode: 'quick20' as const,
      packId: STARTER_PACK.id,
      coachMode: 'always',
      hinted: false,
      msTaken: 100,
      question: { chart, deal: { hand: 'AA', cards: ['As', 'Ah'] as ['As', 'Ah'] } },
    };
    await saveAnswer({ ...base, answer: 'raise', now: new Date('2026-12-18T10:00:00Z'), id: 'a' });
    await saveAnswer({ ...base, answer: 'raise', now: new Date('2026-12-18T10:01:00Z'), id: 'b' });
    await saveAnswer({ ...base, answer: 'fold', now: new Date('2026-12-19T10:00:00Z'), id: 'c' });
    renderDrill('/drills');
    await waitFor(() => expect(screen.getByTestId('hub-answered').textContent).toBe('3'));
    expect(screen.getByTestId('hub-accuracy').textContent).toBe('66.7%');
    expect(screen.getByTestId('hub-last').textContent).toBe('19/12/2026');
    expect(screen.getByTestId('hub-due').textContent).toBe('1');
    expect(screen.getByTestId('hub-queued').textContent).toBe('1 hand in the queue');
    expect(screen.getByRole('link', { name: 'Review mistakes' }).getAttribute('href')).toBe(
      '/drills/preflop?mode=mistakes',
    );
  });

  it('coach off in drills shows no explanation; hint on request shows the main play first', async () => {
    await useCoachSettings.getState().setMode('off');
    renderDrill();
    await startDrill();
    fireEvent.keyDown(window, { key: 'f' });
    await screen.findByTestId('drill-feedback');
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    await act(() => useCoachSettings.getState().setMode('onRequest'));
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await screen.findByTestId('drill-spot');
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    fireEvent.keyDown(window, { key: 'h' });
    expect((await screen.findByTestId('coach-advice')).textContent).toMatch(/^Hint/);
    fireEvent.keyDown(window, { key: 'f' });
    await screen.findByTestId('drill-feedback');
    expect((await db().drillAttempts.toArray()).at(-1)!.hinted).toBe(true);
  });
});
