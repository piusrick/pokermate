import { dealSpot, judgeSpot, type DealRequest, type JudgedSpot } from '@pokermate/coach';
import type { PostflopSpot } from '@pokermate/coach';
import type { Action } from '@pokermate/shared';
import type { RangePack } from '@pokermate/trainer';
import { jobRunner, type JobRunner } from '../workers/runner';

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

export type PostflopRunner = JobRunner<PostflopJob, JudgedSpot | null>;

/** Deals in a Web Worker so the screen never freezes. */
export const postflopRunner = (): PostflopRunner =>
  jobRunner(
    () => new Worker(new URL('../workers/postflop.worker.ts', import.meta.url), { type: 'module' }),
    runPostflopJob,
  );
