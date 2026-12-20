import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { legalActions, seededRng } from '@pokermate/engine';
import {
  freqsFor,
  oddsAnswer,
  oddsQuestion,
  packToJson,
  paintCell,
  parseRange,
  ODDS_DRILLS,
  type OddsDrill as Kind,
  type RangePack,
} from '@pokermate/trainer';
import { heroAdvice } from '../coach/advice';
import { useCoachSettings } from '../coach/settings';
import { db, type DrillAttempt } from '../db/database';
import { HERO_SEAT, defaultSetup } from '../game/setup';
import { useGame } from '../game/store';
import { OddsDrill } from '../screens/OddsDrill';
import { RangeEditor } from '../screens/RangeEditor';
import { Stats } from '../screens/Stats';
import { freshGame, renderWithApp } from '../test-utils';
import { setDrillDeps } from './deps';
import { equityRanges } from './odds';
import { STARTER_PACK, useRangePacks } from './packs';

const SEED = 'fedcba9876543210fedcba9876543210';
const rngFrom = (seed: string) => {
  const r = seededRng(seed);
  return () => r.nextUint32() / 2 ** 32;
};

let ids = 0;
beforeEach(async () => {
  freshGame();
  ids = 0;
  let clock = Date.parse('2026-12-20T09:00:00Z');
  setDrillDeps({
    rng: rngFrom(SEED),
    now: () => new Date((clock += 1000)),
    id: () => `id-${++ids}`,
  });
  useCoachSettings.setState({ mode: 'always', loaded: true });
});

function renderAt(path: string) {
  return renderWithApp(
    <Routes>
      <Route path="/drills/odds" element={<OddsDrill />} />
      <Route path="/drills/ranges" element={<RangeEditor />} />
      <Route path="/stats" element={<Stats />} />
    </Routes>,
    path,
  );
}

async function answer(value: string) {
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /Check answer/ }));
  await screen.findByTestId('drill-feedback');
}

describe('odds drills screen', () => {
  it('odds drill timer, streak and accuracy update after each answer', async () => {
    // The screen draws questions from the same seeded generator, so they can be predicted.
    const predict = rngFrom(SEED);
    const ranges = equityRanges(STARTER_PACK);
    renderAt('/drills/odds?drill=potOdds');
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    expect(screen.getByTestId('drill-timer').textContent).toBe('0s');
    const q1 = oddsQuestion('potOdds', predict, ranges);
    await answer(String(Math.round(oddsAnswer(q1).expected)));
    expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('true');
    expect(screen.getByTestId('drill-streak').textContent).toBe('Streak 1');
    expect(screen.getByTestId('drill-running-accuracy').textContent).toContain('100%');
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    oddsQuestion('potOdds', predict, ranges);
    await answer('99');
    expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('false');
    expect(screen.getByTestId('drill-streak').textContent).toBe('Streak 0');
    expect(screen.getByTestId('drill-running-accuracy').textContent).toContain('50%');
    const stored = await db().drillAttempts.toArray();
    expect(stored.map((a) => a.correct)).toEqual([true, false]);
    expect(stored.every((a) => a.drill === 'potOdds')).toBe(true);
  });

  it('odds drills: answer one of each type', async () => {
    const predict = rngFrom(SEED);
    const ranges = equityRanges(STARTER_PACK);
    renderAt('/drills/odds');
    for (const kind of ODDS_DRILLS as readonly Kind[]) {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${label(kind)}$`) }));
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      const q = oddsQuestion(kind, predict, ranges);
      const { expected } = oddsAnswer(q);
      await answer(String(Math.round(expected * 10) / 10));
      expect(screen.getByTestId('drill-grade').getAttribute('data-grade')).toBe('true');
      // The coach shows the workings.
      expect(screen.getByTestId('coach-advice').textContent).not.toMatch(/odds\.|{{/);
      if (kind === 'rule24') expect(screen.getByTestId('odds-shortcut')).toBeTruthy();
      // Back to the setup for the next drill type.
      cleanup();
      renderAt('/drills/odds');
    }
    const drills = (await db().drillAttempts.toArray()).map((a) => a.drill);
    expect([...drills].sort()).toEqual([...ODDS_DRILLS].sort());
  }, 30_000);
});

function label(k: Kind) {
  return {
    outs: 'Outs',
    potOdds: 'Pot odds',
    equity: 'Equity',
    rule24: 'Rule of 2 and 4',
    combos: 'Combinations',
  }[k];
}

describe('range editor', () => {
  it('range editor: paint, frequency, combo count and percentage update', async () => {
    renderAt('/drills/ranges');
    await screen.findByRole('heading', { name: 'UTG open' });
    const before = screen.getByTestId('range-count').textContent!;
    // Paint 72o as a raise at 50%.
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.5' } });
    expect(screen.getByText('Frequency: 50%')).toBeTruthy();
    const grid = screen.getByTestId('range-grid');
    fireEvent.pointerDown(within(grid).getByRole('button', { name: /^72o:/ }));
    await waitFor(() => expect(screen.getByTestId('range-count').textContent).not.toBe(before));
    const chart = useRangePacks.getState().active.charts.find((c) => c.id === 'rfi-UTG')!;
    expect(freqsFor(chart, '72o')).toEqual({ raise: 0.5, fold: 0.5 });
    // 6 more combos at 50% = +6 combos... 12 offsuit combos x 0.5 = 6.
    const n = (s: string) => Number(s.match(/([\d.]+) combos/)![1]);
    expect(n(screen.getByTestId('range-count').textContent!)).toBeCloseTo(n(before) + 6, 1);
    expect(screen.getByTestId('range-count').textContent).toMatch(/% of hands/);
    // Saved on the device.
    await waitFor(async () => expect(await db().ranges.count()).toBe(1));
  });

  it('an edit made while packs are still loading is not lost', async () => {
    const loading = useRangePacks.getState().load();
    const edited = {
      ...STARTER_PACK,
      charts: STARTER_PACK.charts.map((c) =>
        c.id === 'rfi-UTG' ? paintCell(c, '72o', 'raise', 1) : c,
      ),
    };
    await useRangePacks.getState().save(edited);
    await loading;
    const chart = useRangePacks.getState().active.charts.find((c) => c.id === 'rfi-UTG')!;
    expect(freqsFor(chart, '72o')).toEqual({ raise: 1 });
  });

  it('range editor import and export (text and JSON)', async () => {
    renderAt('/drills/ranges');
    await screen.findByRole('heading', { name: 'UTG open' });
    // Text: replace the raise range of the chart.
    const box = screen.getByRole('textbox', { name: /Raise range as text/ });
    fireEvent.change(box, { target: { value: 'AA,AKs,KQo:0.5,T9s-65s' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply text' }));
    await screen.findByText('Range updated.');
    const chart = useRangePacks.getState().active.charts.find((c) => c.id === 'rfi-UTG')!;
    expect(freqsFor(chart, 'KQo')).toEqual({ raise: 0.5, fold: 0.5 });
    expect(freqsFor(chart, 'KK')).toEqual({ fold: 1 });
    // The box now shows the chart's raise range, which reads back as the same hands.
    const shown = parseRange((box as HTMLTextAreaElement).value);
    const typed = parseRange('AA,AKs,KQo:0.5,T9s-65s');
    expect(shown.ok && [...shown.range].sort()).toEqual(typed.ok && [...typed.range].sort());
    // A bad item is refused with a reason.
    fireEvent.change(box, { target: { value: 'AA,ZZ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply text' }));
    expect((await screen.findByRole('status')).textContent).toContain('ZZ');
    // JSON: import a pack file.
    const imported: RangePack = {
      ...STARTER_PACK,
      id: 'friend-pack',
      name: 'Friend pack',
      source: 'imported',
    };
    const file = new File([packToJson(imported)], 'friend.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('import-json'), { target: { files: [file] } });
    await screen.findByText('Imported "Friend pack".');
    expect((await db().ranges.get('friend-pack'))?.name).toBe('Friend pack');
    // A broken file is refused.
    const bad = new File(['{"schemaVersion":1}'], 'bad.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('import-json'), { target: { files: [bad] } });
    await screen.findByText(/Could not import/);
  });

  it('editing a starter chart changes what the coach recommends', async () => {
    const g = () => useGame.getState();
    await g().startSession({ ...defaultSetup(6), botDelayMs: 0 });
    // Find a hero decision the coach answers from a chart.
    let advice = heroAdvice(g().hand!, g().session!.botProfiles);
    for (let i = 0; i < 30 && advice?.why.source !== 'chart'; i++) {
      while (g().hand!.status === 'betting' && g().hand!.toAct === HERO_SEAT)
        await g().act(legalActions(g().hand!)!.canCheck ? { type: 'check' } : { type: 'fold' });
      await g().nextHand();
      advice = heroAdvice(g().hand!, g().session!.botProfiles);
    }
    expect(advice?.why.source).toBe('chart');
    const { id, hand, freqs } = advice!.why.chart!;
    const flipTo = (freqs.fold ?? 0) >= 0.5 ? 'raise' : 'fold';
    const pack = useRangePacks.getState().active;
    await act(() =>
      useRangePacks.getState().save({
        ...pack,
        charts: pack.charts.map((c) => (c.id === id ? paintCell(c, hand, flipTo, 1) : c)),
      }),
    );
    const after = heroAdvice(g().hand!, g().session!.botProfiles)!;
    expect(after.why.chart?.freqs).toEqual({ [flipTo]: 1 });
    expect(after.action).not.toBe(advice!.action);
  });
});

describe('drill stats', () => {
  it('drill accuracy by drill type, position and spot on the Stats screen', async () => {
    const base = {
      promptRef: 'x',
      answer: null,
      msTaken: 1000,
      runId: 'r',
      mode: 'quick20',
    };
    const rows: DrillAttempt[] = [
      {
        ...base,
        id: 'a',
        drill: 'preflop',
        correct: true,
        result: 'right',
        at: '2026-12-18T10:00:00Z',
        heroPos: 'BTN',
        chartId: 'rfi-BTN',
      },
      {
        ...base,
        id: 'b',
        drill: 'preflop',
        correct: false,
        result: 'wrong',
        at: '2026-12-18T10:01:00Z',
        heroPos: 'BTN',
        chartId: 'vs-CO-BTN',
      },
      {
        ...base,
        id: 'c',
        drill: 'preflop',
        correct: 'inaccurate',
        result: 'inaccurate',
        at: '2026-12-19T10:00:00Z',
        heroPos: 'SB',
        chartId: 'vs3bet-SB',
      },
      {
        ...base,
        id: 'd',
        drill: 'outs',
        correct: true,
        result: 'right',
        at: '2026-12-19T11:00:00Z',
      },
    ];
    await db().drillAttempts.bulkPut(rows);
    renderAt('/stats');
    const section = await screen.findByTestId('drill-accuracy');
    await waitFor(() => expect(within(section).getByTestId('drill-row-preflop')).toBeTruthy());
    const cells = (k: string) =>
      [...within(section).getByTestId(`drill-row-${k}`).querySelectorAll('td')].map(
        (td) => td.textContent,
      );
    expect(cells('preflop')).toEqual(['Preflop trainer', '3', '33.3%']);
    expect(cells('outs')).toEqual(['Outs', '1', '100%']);
    expect(cells('BTN')).toEqual(['BTN', '2', '50%']);
    expect(cells('SB')).toEqual(['SB', '1', '0%']);
    expect(cells('open')).toEqual(['First in (open)', '1', '100%']);
    expect(cells('vsOpen')).toEqual(['Facing an open', '1', '0%']);
    expect(cells('vs3bet')).toEqual(['Facing a 3-bet', '1', '0%']);
    // One point per day: 18/12 50%, 19/12 50%.
    expect(within(section).getByTestId('accuracy-chart').getAttribute('data-points')).toBe('50,50');
  });
});
