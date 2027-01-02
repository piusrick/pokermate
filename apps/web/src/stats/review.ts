import {
  DEFAULT_DATA,
  POSTFLOP_DRILL,
  reviewHand,
  seedFrom,
  type ReviewHand,
} from '@pokermate/coach';
import type { ReviewedHand } from '@pokermate/stats';
import type { RangePack } from '@pokermate/trainer';
import { db, type HandReview } from '../db/database';
import { importHand } from '../drills/spot';
import type { StoredHand } from '../game/summary';
import { notRoomHands } from '../rooms/history';
import { jobRunner, type JobRunner } from '../workers/runner';

/** Raise this when the way decisions are judged changes, so stored hands are judged again. */
const REVIEW_VERSION = 1;
/** Hands judged and saved at a time, so leaving the screen loses little. */
export const REVIEW_CHUNK = 20;

export interface ReviewJob {
  hands: ReviewHand[];
  pack: RangePack;
}
export type ReviewRunner = JobRunner<ReviewJob, ReviewedHand[]>;

export const runReviewJob = ({ hands, pack }: ReviewJob): ReviewedHand[] =>
  hands.map((h) => ({ id: h.id, decisions: reviewHand(h, pack) }));

export const reviewRunner = (): ReviewRunner =>
  jobRunner(
    () => new Worker(new URL('../workers/review.worker.ts', import.meta.url), { type: 'module' }),
    runReviewJob,
  );

/** The hands My leaks looks at: bot games only, without replays and practice hands. */
export const leakHands = (hands: readonly StoredHand[]): StoredHand[] =>
  notRoomHands(hands).filter((h) => !h.isReplay);

/** Identifies the ranges and rules in use; a new one means the hands are judged again. */
export const reviewBasis = (pack: RangePack): string =>
  seedFrom(JSON.stringify([REVIEW_VERSION, pack.charts, DEFAULT_DATA, POSTFLOP_DRILL]));

/**
 * Compare every hand with the coach, newest first, saving as it goes. Hands judged before are not
 * judged again. `onProgress` gets the hands done so far, oldest first; return false to stop.
 */
export async function reviewAll(
  hands: readonly StoredHand[],
  pack: RangePack,
  runner: ReviewRunner,
  onProgress: (done: ReviewedHand[], total: number) => boolean,
): Promise<void> {
  const basis = reviewBasis(pack);
  const stored = await db().handReviews.bulkGet(hands.map((h) => h.id));
  const done = new Map<string, ReviewedHand>();
  for (const r of stored) if (r?.basis === basis) done.set(r.id, r);
  const report = () =>
    onProgress(
      hands.flatMap((h) => done.get(h.id) ?? []),
      hands.length,
    );
  const todo = hands.filter((h) => !done.has(h.id)).reverse();
  if (!report()) return;
  for (let i = 0; i < todo.length; i += REVIEW_CHUNK) {
    const chunk = todo.slice(i, i + REVIEW_CHUNK);
    const job = chunk.flatMap((h) => {
      const from = importHand(h);
      return from ? [{ id: h.id, ...from }] : [];
    });
    const results = new Map((await runner.run({ hands: job, pack })).map((r) => [r.id, r]));
    const rows: HandReview[] = chunk.map((h) => ({
      id: h.id,
      basis,
      decisions: [...(results.get(h.id)?.decisions ?? [])],
    }));
    await db().handReviews.bulkPut(rows);
    for (const r of rows) done.set(r.id, r);
    if (!report()) return;
  }
}
