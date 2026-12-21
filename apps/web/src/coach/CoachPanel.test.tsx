import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import postflop from '../../../../data/coach/postflop.json';
import { App } from '../App';
import { db } from '../db/database';
import { defaultSetup, HERO_SEAT } from '../game/setup';
import { useGame } from '../game/store';
import { resources } from '../allLocales';
import { freshGame, playHands, renderWithApp } from '../test-utils';
import { decodeAdvice, heroAdvice } from './advice';
import { useCoachSettings } from './settings';

const g = () => useGame.getState();

/** Start a game and deal until it is the hero's turn. */
async function heroTurn(): Promise<void> {
  await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
  for (let i = 0; i < 20 && g().hand?.toAct !== HERO_SEAT; i++) {
    if (g().hand?.status === 'complete') await g().nextHand();
  }
  expect(g().hand?.toAct).toBe(HERO_SEAT);
}

describe('coach at the bot table', () => {
  beforeEach(async () => {
    freshGame();
    useCoachSettings.setState({ mode: 'always', loaded: true });
  });

  it("coach panel shows a suggestion on the hero's turn in Always show mode", async () => {
    await heroTurn();
    renderWithApp(<App />, '/play/table');
    const panel = await screen.findByTestId('coach-panel');
    expect(panel.textContent).toContain('Reference only');
    const advice = heroAdvice(g().hand!, g().session!.botProfiles)!;
    expect(screen.getByTestId('coach-suggestion').textContent).toMatch(
      {
        fold: /^Fold$/,
        check: /^Check$/,
        call: /^Call /,
        bet: /^Bet /,
        raise: /^Raise to /,
        allIn: /^All-in/,
      }[advice.action],
    );
    expect(screen.getByTestId('coach-reason').textContent).not.toMatch(/coach\.|{{/);
    expect(screen.getByText('Why?')).toBeTruthy();
  });

  it('Off hides the panel; Hint on request shows it only after the button or H', async () => {
    await heroTurn();
    useCoachSettings.setState({ mode: 'off' });
    renderWithApp(<App />, '/play/table');
    await screen.findByTestId('coach-panel');
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    act(() => useCoachSettings.setState({ mode: 'onRequest' }));
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    fireEvent.keyDown(window, { key: 'h' });
    expect(await screen.findByTestId('coach-advice')).toBeTruthy();
    act(() => useCoachSettings.setState({ mode: 'off' }));
    act(() => useCoachSettings.setState({ mode: 'onRequest' }));
    // Still revealed for the same decision; the button works too.
    expect(screen.getByTestId('coach-advice')).toBeTruthy();
  });

  it('Review after my action says whether the choice matched', async () => {
    await heroTurn();
    useCoachSettings.setState({ mode: 'review' });
    renderWithApp(<App />, '/play/table');
    await screen.findByText(/will review it afterwards/);
    const advice = heroAdvice(g().hand!, g().session!.botProfiles)!;
    await act(() => g().act(advice.play));
    // After the hero acts (and the bots reply), the review shows unless it is the hero's turn again.
    if (g().hand!.toAct !== HERO_SEAT) {
      const review = await screen.findByTestId('coach-review');
      expect(review.textContent).toContain('Same as the coach');
    }
  });

  it('coach mode is remembered after a reload', async () => {
    await useCoachSettings.getState().setMode('onRequest');
    useCoachSettings.setState({ mode: 'always', loaded: false });
    await useCoachSettings.getState().load();
    expect(useCoachSettings.getState().mode).toBe('onRequest');
    expect((await db().settings.get('settings'))?.coachMode).toBe('onRequest');
  });

  it('coach advice is saved with each hand', async () => {
    const hands = await playHands(6);
    const withHero = hands.filter((h) => h.actions.some((a) => a.seat === HERO_SEAT));
    expect(withHero.length).toBeGreaterThan(0);
    for (const h of withHero) {
      for (const a of h.actions.filter((x) => x.seat === HERO_SEAT)) {
        const advised = h.coachAdvice?.[a.seq];
        expect(advised).toBeDefined();
        expect(['fold', 'check', 'call', 'bet', 'raise', 'allIn']).toContain(
          decodeAdvice(advised!).action,
        );
      }
    }
  });

  it('session summary lists the hands that differed most from the coach, with replayer links', async () => {
    await playHands(10);
    const id = g().session!.id;
    await g().endSession();
    renderWithApp(<App />, `/play/summary/${id}`);
    await screen.findByText('Where you and the coach differed most');
    const hands = await db().hands.where('sessionId').equals(id).toArray();
    const differs = hands.some((h) =>
      h.actions.some(
        (a) =>
          a.seat === HERO_SEAT &&
          h.coachAdvice?.[a.seq] &&
          decodeAdvice(h.coachAdvice[a.seq]!).action !== a.action.type,
      ),
    );
    if (differs) {
      const list = await screen.findByTestId('summary-coach');
      const links = list.querySelectorAll('a');
      expect(links.length).toBeGreaterThan(0);
      expect(links.length).toBeLessThanOrEqual(5);
      expect(links[0]!.getAttribute('href')).toMatch(/^\/history\//);
    }
    await waitFor(() => expect(screen.getByText(/differed most/)).toBeTruthy());
  });

  it('every coach sentence key exists in all three languages', () => {
    const ids = [
      ...postflop.rules.map((r) => r.id),
      'chart',
      'chartVsRaise',
      'looseOpener',
      'tightOpener',
      'limpedPot',
      'bigPot',
    ];
    for (const lng of ['en', 'zh-Hans', 'zh-Hant'] as const) {
      const coach = (
        resources[lng].common as unknown as { coach: Record<string, Record<string, string>> }
      ).coach;
      for (const id of ids) {
        expect(coach.reason![id], `${lng} reason ${id}`).toBeTruthy();
        if (id !== 'chartVsRaise') expect(coach.ruleName![id], `${lng} rule ${id}`).toBeTruthy();
      }
      for (const a of ['fold', 'check', 'call', 'bet', 'raise', 'allIn'])
        expect(coach.actionWord![a] && coach.suggest![a]).toBeTruthy();
      for (const p of ['open', 'threeBet', 'fourBet', 'call', 'bigBlindCall', 'limp', 'blind'])
        expect(coach.preflop![p]).toBeTruthy();
    }
  });
});
