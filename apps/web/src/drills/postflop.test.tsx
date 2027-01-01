import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { judgeSpot, spotHand } from '@pokermate/coach';
import { seededRng } from '@pokermate/engine';
import { useCoachSettings } from '../coach/settings';
import { db } from '../db/database';
import type { StoredHand } from '../game/summary';
import { DrillsHub } from '../screens/DrillsHub';
import { Home } from '../screens/Home';
import { PostflopDrill } from '../screens/PostflopDrill';
import { freshGame, playHands, renderWithApp } from '../test-utils';
import { setDrillDeps } from './deps';
import { STARTER_PACK } from './packs';
import { duePostflop, explanationFor, ownSpots, savePostflopAnswer, setSpots } from './postflop';

let clock = 0;
let ids = 0;
beforeEach(() => {
  freshGame();
  ids = 0;
  clock = Date.parse('2027-01-01T09:00:00Z');
  const r = seededRng('fedcba9876543210fedcba9876543210');
  setDrillDeps({
    rng: () => r.nextUint32() / 2 ** 32,
    now: () => new Date((clock += 1000)),
    id: () => `id-${++ids}`,
  });
  useCoachSettings.setState({ mode: 'always', loaded: true });
});

const open = (path = '/drills/postflop') =>
  renderWithApp(
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/drills" element={<DrillsHub />} />
      <Route path="/drills/postflop" element={<PostflopDrill />} />
    </Routes>,
    path,
  );
const start = async () => fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
const actions = async () =>
  within(await screen.findByRole('group', { name: 'Your action' })).getAllByRole('button');

/** Stored hands where the player went against the coach on every postflop decision. */
async function handsAgainstCoach(): Promise<StoredHand[]> {
  await playHands(12);
  const hands = await db().hands.toArray();
  for (const h of hands) {
    h.coachAdvice = {};
    for (const a of h.actions)
      if (a.seat === h.heroSeat && a.street !== 'preflop')
        h.coachAdvice[a.seq] = a.action.type === 'fold' ? 'call:300:callOdds' : 'fold::foldNoOdds';
  }
  return hands;
}

describe('postflop trainer', () => {
  it('the answer is hidden until answered; a hint marks the attempt as hinted', async () => {
    await useCoachSettings.getState().setMode('onRequest');
    open();
    await start();
    const buttons = await actions();
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    expect(screen.queryByTestId('drill-best')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show hint/ }));
    expect(screen.getByTestId('coach-suggestion')).toBeTruthy();
    fireEvent.click(buttons[0]!);
    await screen.findByTestId('drill-feedback');
    expect(screen.getByTestId('coach-reason').textContent).not.toMatch(/coach\.|{{/);
    const [a] = await db().drillAttempts.toArray();
    expect(a).toMatchObject({ drill: 'postflop', hinted: true, source: 'dealt' });
    expect(a!.topics).toBeInstanceOf(Array);
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() => expect(screen.queryByTestId('drill-feedback')).toBeNull());
    await waitFor(() => expect(screen.queryByTestId('coach-advice')).toBeNull());
  });

  it('with the coach always on, the suggestion still waits for the answer', async () => {
    open();
    await start();
    await actions();
    expect(screen.queryByTestId('coach-advice')).toBeNull();
    fireEvent.keyDown(window, { key: '1' });
    await screen.findByTestId('drill-feedback');
    expect(screen.getByTestId('coach-advice')).toBeTruthy();
  });

  it('own-hand spots only use decisions that differed from the coach', async () => {
    const hands = await handsAgainstCoach();
    const all = ownSpots(hands);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) {
      expect(spotHand(s)).not.toBeNull();
      expect(s.played).toBeDefined();
    }
    // Agreeing with the coach, replays, room hands and hands without advice are left out.
    const agreed = hands.map((h) => ({
      ...h,
      coachAdvice: Object.fromEntries(
        h.actions.map((a) => [
          a.seq,
          `${a.action.type}:${'to' in a.action ? a.action.to : 'amount' in a.action ? a.action.amount : ''}:x`,
        ]),
      ),
    }));
    expect(ownSpots(agreed)).toEqual([]);
    expect(ownSpots(hands.map((h) => ({ ...h, isReplay: true })))).toEqual([]);
    expect(ownSpots(hands.map((h) => ({ ...h, mode: 'room' as const })))).toEqual([]);
    expect(ownSpots(hands.map((h) => ({ ...h, coachAdvice: {} })))).toEqual([]);
  });

  it('says so when there are no own hands to practise', async () => {
    open('/drills/postflop?source=own');
    await start();
    expect((await screen.findByTestId('drill-none')).textContent).toMatch(/Play some hands/);
  });

  it('a missed spot joins Mistakes Only and clears after three right answers', async () => {
    if (!setSpots.ok) throw new Error(setSpots.error);
    const { spot, answer } = setSpots.spots[0]!;
    const question = judgeSpot(spot, STARTER_PACK, { answer: answer! })!;
    const give = (right: boolean, now: number) =>
      savePostflopAnswer({
        question,
        answer: right ? question.accepted[0]! : null,
        msTaken: 1,
        runId: 'r',
        mode: 'quick20',
        coachMode: 'always',
        hinted: false,
        now: new Date(now),
        id: `a-${now}`,
      });
    const day = 24 * 3600_000;
    const t = Date.parse('2027-01-01T00:00:00Z');
    expect(await give(true, t)).toBe(true);
    expect(await db().reviewQueue.count()).toBe(0);
    expect(await give(false, t + 1)).toBe(false);
    expect(await duePostflop(t + 1)).toHaveLength(0);
    const due = await duePostflop(t + day);
    expect(due).toHaveLength(1);
    expect(JSON.parse(due[0]!.promptRef)).toEqual(spot);
    await give(true, t + day);
    await give(true, t + 3 * day);
    expect(await db().reviewQueue.count()).toBe(1);
    await give(true, t + 5 * day);
    expect(await db().reviewQueue.count()).toBe(0);
  });

  it('Mistakes Only asks the missed spot again; Home and the hub point to it', async () => {
    if (!setSpots.ok) throw new Error(setSpots.error);
    const { spot, answer } = setSpots.spots[2]!;
    await savePostflopAnswer({
      question: judgeSpot(spot, STARTER_PACK, { answer: answer! })!,
      answer: null,
      msTaken: 1,
      runId: 'r',
      mode: 'quick20',
      coachMode: 'always',
      hinted: false,
      now: new Date('2026-12-30T09:00:00Z'),
      id: 'missed',
    });
    const home = open('/');
    expect((await screen.findByTestId('home-postflop-mistakes')).textContent).toBe(
      '1 postflop mistake to review',
    );
    home.unmount();
    const hub = open('/drills');
    await screen.findByTestId('hub-postflop-due');
    expect(screen.getByTestId('hub-postflop-answered').textContent).toBe('1');
    hub.unmount();
    open('/drills/postflop?mode=mistakes');
    await start();
    await actions();
    const shown = [...screen.getByTestId('drill-hand').querySelectorAll('[data-card]')];
    expect(shown.map((c) => c.getAttribute('data-card'))).toEqual(spot.heroCards);
    expect(screen.queryByTestId('drill-why')).toBeNull();
    const call = (await actions()).find((b) => b.textContent!.startsWith('Call'))!;
    fireEvent.click(call);
    await screen.findByTestId('drill-feedback');
    expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('true');
    expect(screen.getByTestId('drill-why').textContent).toBe(
      // Written as 1.8bb and 7.3bb in the file, shown in chips like the rest of the screen.
      explanationFor(spot.id, 'en')!.replace('1.8bb', '540').replace('7.3bb', '2,190'),
    );
    fireEvent.click(screen.getByRole('button', { name: /See results/ }));
    await screen.findByTestId('drill-result');
  });

  it('the written explanation follows the language', async () => {
    renderWithApp(<PostflopDrill />, '/drills/postflop?source=set', 'zh-Hant');
    fireEvent.click(await screen.findByRole('button', { name: '開始' }));
    await screen.findByTestId('drill-hand');
    fireEvent.keyDown(window, { key: 'c' });
    expect((await screen.findByTestId('drill-why')).textContent).toMatch(/[\u4e00-\u9fff]{4}/);
  });

  it('Timed: running out of time counts as wrong', async () => {
    open('/drills/postflop?mode=timed');
    fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '5' } });
    await start();
    await screen.findByTestId('drill-timer');
    await waitFor(
      () => expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('false'),
      { timeout: 8000 },
    );
    expect((await db().drillAttempts.toArray())[0]).toMatchObject({ answer: null, correct: false });
  }, 12_000);
});
