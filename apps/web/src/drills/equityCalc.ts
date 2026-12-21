import type { Card } from '@pokermate/shared';
import { parseCards, seededRng } from '@pokermate/engine';
import {
  checkCalc,
  classCombos,
  exactCalc,
  newTally,
  planCalc,
  sampleCalc,
  tallyEquity,
  type CalcPlayer,
  type CalcProblem,
  type CalcRequest,
  type Combo,
} from '@pokermate/equity';
import { parseRange } from '@pokermate/trainer';

/** Why an input line could not be read; messages in locales (equity.errors.*). */
export type InputProblem = 'badCards' | 'badRange' | 'empty';

/** "as kd", "AsKd" or "As, Kd": ranks upper case, suits lower case. */
export function readCards(text: string): Card[] | null {
  const compact = text.replace(/[\s,]+/g, '');
  const norm = [...compact].map((ch, i) => (i % 2 ? ch.toLowerCase() : ch.toUpperCase())).join('');
  try {
    return parseCards(norm);
  } catch {
    return null;
  }
}

/** One player's box: two exact cards ("AsKd") or a range in the range text format. */
export function readPlayer(text: string): { player: CalcPlayer } | { problem: InputProblem } {
  const t = text.trim();
  if (!t) return { problem: 'empty' };
  const cards = /^[2-9tjqka][shdc]\s*,?\s*[2-9tjqka][shdc]$/i.test(t) ? readCards(t) : null;
  if (cards && cards.length === 2) {
    if (cards[0] === cards[1]) return { problem: 'badCards' };
    return { player: { combos: [{ combo: cards as Combo, weight: 1 }] } };
  }
  const parsed = parseRange(t.replace(/\s+/g, ''));
  if (!parsed.ok) return { problem: 'badRange' };
  const combos = [...parsed.range].flatMap(([cls, weight]) =>
    classCombos(cls).map((combo) => ({ combo, weight })),
  );
  if (!combos.length) return { problem: 'empty' };
  return { player: { combos } };
}

export interface CalcProgress {
  equity: number[];
  samples: number;
  exact: boolean;
  done: boolean;
}

export interface CalcJob {
  request: CalcRequest;
  /** Monte Carlo trials when the exact work is too big. */
  trials: number;
  seed: string;
}

export type CalcMessage =
  { kind: 'progress'; progress: CalcProgress } | { kind: 'problem'; problem: CalcProblem };

/** Monte Carlo batch size: progress is reported (and a cancel can land) between batches. */
export const BATCH = 10_000;

/** Runs a job, calling `post` with progress; used by the worker and, in tests, inline. */
export function* runJob(job: CalcJob): Generator<CalcMessage, void, void> {
  const problem = checkCalc(job.request);
  if (problem) {
    yield { kind: 'problem', problem };
    return;
  }
  const plan = planCalc(job.request);
  if (plan.exact) {
    const t = exactCalc(job.request);
    yield {
      kind: 'progress',
      progress: { equity: tallyEquity(t), samples: t.samples, exact: true, done: true },
    };
    return;
  }
  const rng = seededRng(job.seed);
  const t = newTally(job.request.players.length);
  while (t.samples < job.trials) {
    try {
      sampleCalc(job.request, Math.min(BATCH, job.trials - t.samples), rng, t);
    } catch {
      yield { kind: 'problem', problem: 'noDeal' };
      return;
    }
    yield {
      kind: 'progress',
      progress: {
        equity: tallyEquity(t),
        samples: t.samples,
        exact: false,
        done: t.samples >= job.trials,
      },
    };
  }
}

/** Something that runs jobs off the main thread and can be stopped. */
export interface CalcRunner {
  start(job: CalcJob, onMessage: (m: CalcMessage) => void): void;
  cancel(): void;
}

/** The real runner: a Web Worker, terminated on cancel and started afresh for the next job. */
export function workerCalcRunner(): CalcRunner {
  let worker: Worker | null = null;
  return {
    start(job, onMessage) {
      worker?.terminate();
      worker = new Worker(new URL('../workers/equity.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<CalcMessage>) => onMessage(e.data);
      worker.postMessage(job);
    },
    cancel() {
      worker?.terminate();
      worker = null;
    },
  };
}

/** Tests: runs batches on timers so a cancel between batches stops it, like the worker. */
export function inlineCalcRunner(): CalcRunner {
  let token = 0;
  return {
    start(job, onMessage) {
      const mine = ++token;
      const it = runJob(job);
      const step = () => {
        if (mine !== token) return;
        const next = it.next();
        if (next.done) return;
        onMessage(next.value);
        setTimeout(step, 0);
      };
      setTimeout(step, 0);
    },
    cancel() {
      token++;
    },
  };
}

let runnerFactory: () => CalcRunner = workerCalcRunner;

export function calcRunner(): CalcRunner {
  return runnerFactory();
}

/** Tests swap in the inline runner (jsdom has no workers). */
export function setCalcRunner(f: () => CalcRunner): void {
  runnerFactory = f;
}
