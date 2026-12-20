/** Spaced repetition for drill questions answered wrongly (spec F4 "Should"). */
export interface ReviewItem {
  /** Unique per question, e.g. "rfi-UTG|A5o". */
  id: string;
  drill: string;
  /** What to ask again (a chart id and hand class for the preflop trainer). */
  promptRef: string;
  /** Epoch milliseconds when it is next due. */
  dueAt: number;
  /** Right answers in a row since the last mistake. */
  streak: number;
}

const MINUTE = 60_000;
/** Gaps after the 1st and 2nd right answers; the 3rd right answer takes the item out of the queue. */
export const REVIEW_GAPS_MS = [10 * MINUTE, 24 * 60 * MINUTE] as const;
export const RIGHT_TO_CLEAR = 3;

/** A wrong answer: (re)queue the question to come back in one minute, streak reset. */
export function onWrong(
  item: ReviewItem | undefined,
  base: Omit<ReviewItem, 'dueAt' | 'streak'>,
  now: number,
): ReviewItem {
  return { ...(item ?? base), dueAt: now + MINUTE, streak: 0 };
}

/** A right answer to a queued question: wait longer each time; null once it is cleared. */
export function onRight(item: ReviewItem, now: number): ReviewItem | null {
  const streak = item.streak + 1;
  if (streak >= RIGHT_TO_CLEAR) return null;
  return { ...item, streak, dueAt: now + REVIEW_GAPS_MS[streak - 1]! };
}

/** Items due now, soonest first. */
export function dueItems(queue: readonly ReviewItem[], now: number): ReviewItem[] {
  return queue.filter((q) => q.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
}
