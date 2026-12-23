import type { Action } from '@pokermate/shared';
import { createBot, type Difficulty, type Mood } from '@pokermate/bots';
import { seededRng, type LegalActions, type PlayerView } from '@pokermate/engine';

export interface BotRequest {
  profileId: string;
  difficulty: Difficulty;
  view: PlayerView;
  legal: LegalActions;
  seed: string;
  /** Tilt, slips, form and confidence for this decision; left out, the bot plays its profile as written. */
  mood?: Mood;
}

export interface BotRunner {
  decide(request: BotRequest): Promise<Action>;
}

export function decideNow({ profileId, difficulty, view, legal, seed, mood }: BotRequest): Action {
  return createBot(profileId, difficulty).decide(view, legal, seededRng(seed), mood);
}

/** Runs bots on the main thread (tests and browsers without workers). */
export const inlineRunner: BotRunner = {
  decide: (request) => Promise.resolve(decideNow(request)),
};

/** Runs bot decisions in a Web Worker so equity sampling never blocks the screen. */
export function workerRunner(): BotRunner {
  const worker = new Worker(new URL('../workers/bot.worker.ts', import.meta.url), {
    type: 'module',
  });
  let nextId = 1;
  const waiting = new Map<number, { resolve: (a: Action) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<{ id: number; action?: Action; error?: string }>) => {
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.action) w.resolve(e.data.action);
    else w.reject(new Error(e.data.error ?? 'Bot failed'));
  };
  return {
    decide(request) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, request });
      });
    },
  };
}

export function defaultRunner(): BotRunner {
  return typeof Worker === 'undefined' ? inlineRunner : workerRunner();
}
