import { dueItems, onRight, onWrong, type OddsQuestion, type ReviewItem } from '@pokermate/trainer';
import { db } from '../db/database';

/** All odds-drill mistakes share one queue name; the question itself is kept as JSON. */
export const ODDS_QUEUE = 'odds';

/** Local midnight at the start of `now`'s day. */
export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Mistakes the Home screen reminds you about (docs/SPEC.md flow 3: "Home surfaces the next
 * day"). A fresh miss (streak 0) shows from the next day; a scheduled review shows once due.
 */
export function forHome(items: readonly ReviewItem[], now: number): ReviewItem[] {
  const today = startOfDay(now);
  return dueItems(items, now).filter((i) => i.streak > 0 || i.dueAt < today);
}

export interface HomeMistakes {
  preflop: number;
  postflop: number;
  odds: number;
}

export async function homeMistakes(now = Date.now()): Promise<HomeMistakes> {
  const all = await db().reviewQueue.toArray();
  const shown = forHome(all, now);
  return {
    preflop: shown.filter((i) => i.drill === 'preflop').length,
    postflop: shown.filter((i) => i.drill === 'postflop').length,
    odds: shown.filter((i) => i.drill === ODDS_QUEUE).length,
  };
}

export function oddsReviewId(ref: string): string {
  return `${ODDS_QUEUE}|${ref}`;
}

/** Put a missed odds question in the queue, or move a queued one on after a right answer. */
export async function recordOddsReview(
  question: OddsQuestion,
  ref: string,
  correct: boolean,
  now: number,
): Promise<void> {
  const d = db();
  const id = oddsReviewId(ref);
  await d.transaction('rw', d.reviewQueue, async () => {
    const queued = await d.reviewQueue.get(id);
    if (correct) {
      if (!queued) return;
      const next = onRight(queued, now);
      if (next) await d.reviewQueue.put(next);
      else await d.reviewQueue.delete(id);
      return;
    }
    await d.reviewQueue.put(
      onWrong(queued, { id, drill: ODDS_QUEUE, promptRef: JSON.stringify(question) }, now),
    );
  });
}

/** Odds questions due again, soonest first (for Mistakes Only). */
export async function dueOddsMistakes(now = Date.now()): Promise<OddsQuestion[]> {
  const all = await db().reviewQueue.where('drill').equals(ODDS_QUEUE).toArray();
  return dueItems(all, now).flatMap((i) => {
    try {
      return [JSON.parse(i.promptRef) as OddsQuestion];
    } catch {
      return [];
    }
  });
}
