import { dealSpot, judgeSpot, type DealRequest, type JudgedSpot } from '@pokermate/coach';
import type { PostflopSpot } from '@pokermate/coach';
import type { Action } from '@pokermate/shared';
import type { RangePack } from '@pokermate/trainer';

export type PostflopJob =
  | { kind: 'deal'; request: DealRequest; pack: RangePack }
  | { kind: 'judge'; spot: PostflopSpot; answer?: Action[] | undefined; pack: RangePack };

/** Deal a fresh spot, or work out the right plays for a given one. Null when there is none. */
export function runPostflopJob(job: PostflopJob): JudgedSpot | null {
  if (job.kind === 'judge')
    return judgeSpot(job.spot, job.pack, job.answer ? { answer: job.answer } : {});
  const spot = dealSpot(job.request, job.pack);
  return spot && judgeSpot(spot, job.pack);
}

export interface PostflopRunner {
  run(job: PostflopJob): Promise<JudgedSpot | null>;
  stop(): void;
}

/** Deals in a Web Worker so the screen never freezes; on the main thread where there is none (tests). */
export function postflopRunner(): PostflopRunner {
  if (typeof Worker === 'undefined')
    return { run: (job) => Promise.resolve(runPostflopJob(job)), stop: () => undefined };
  const worker = new Worker(new URL('../workers/postflop.worker.ts', import.meta.url), {
    type: 'module',
  });
  let nextId = 1;
  const waiting = new Map<
    number,
    { resolve: (j: JudgedSpot | null) => void; reject: (e: Error) => void }
  >();
  worker.onmessage = (
    e: MessageEvent<{ id: number; result?: JudgedSpot | null; error?: string }>,
  ) => {
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.error !== undefined) w.reject(new Error(e.data.error));
    else w.resolve(e.data.result ?? null);
  };
  worker.onerror = () => {
    for (const w of waiting.values()) w.reject(new Error('The postflop worker failed'));
    waiting.clear();
  };
  return {
    run: (job) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, job });
      }),
    stop: () => worker.terminate(),
  };
}
