import {
  gradePostflop,
  spotHand,
  validateSpots,
  type JudgedSpot,
  type PostflopSpot,
  type PostflopStreet,
  type PostflopTopic,
  type SetSpot,
} from '@pokermate/coach';
import { positions } from '@pokermate/engine';
import type { Action } from '@pokermate/shared';
import {
  dueItems,
  onRight,
  onWrong,
  type DrillMode,
  type RangePack,
  type ReviewItem,
} from '@pokermate/trainer';
import spotsJson from '../../../../data/postflop/spots.json';
import { difference } from '../coach/advice';
import { db, type DrillAttempt } from '../db/database';
import { HERO_SEAT } from '../game/setup';
import type { StoredHand } from '../game/summary';
import { notRoomHands } from '../rooms/history';
import { drillDeps } from './deps';
import type { PostflopRunner } from './postflopRunner';
import { importHand } from './spot';

/** Where the questions come from. */
export const SPOT_SOURCES = ['dealt', 'own', 'set'] as const;
export type SpotSource = (typeof SPOT_SOURCES)[number];

export const POSTFLOP_QUEUE = 'postflop';

/** The owner's set spots, or the reason the file cannot be used. */
export const setSpots = validateSpots(spotsJson);

const setSpot = (id: string): SetSpot | undefined =>
  setSpots.ok ? setSpots.spots.find((s) => s.spot.id === id) : undefined;

/** The written explanation of a set spot in the player's language (English if it has none). */
export function explanationFor(spotId: string, language: string): string | null {
  const why = setSpot(spotId)?.why;
  return why ? (why[language] ?? why.en ?? null) : null;
}

/** Postflop decisions in stored bot hands where the player chose a different action from the coach. */
export function ownSpots(hands: readonly StoredHand[]): PostflopSpot[] {
  const out: PostflopSpot[] = [];
  for (const h of notRoomHands(hands)) {
    if (h.isReplay || !h.coachAdvice) continue;
    const from = importHand(h);
    if (!from) continue;
    for (const i of from.decisions) {
      const a = h.actions[i]!;
      const boardCount = { flop: 3, turn: 4, river: 5 }[a.street as string];
      const advised = h.coachAdvice[a.seq];
      // Below 2 only the bet size differed.
      if (!boardCount || !advised || difference(advised, a.action) < 2) continue;
      out.push({
        id: `hand-${h.id}-${i}`,
        source: 'own',
        table: from.table,
        heroCards: from.heroCards,
        board: from.board.slice(0, boardCount),
        actions: from.actions.slice(0, i),
        styles: from.styles,
        played: a.action,
      });
    }
  }
  return out;
}

function shuffled<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(drillDeps.rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const newSeed = () =>
  Array.from({ length: 4 }, () =>
    Math.max(1, Math.floor(drillDeps.rng() * 2 ** 32))
      .toString(16)
      .padStart(8, '0'),
  ).join('');

export interface PostflopSettings {
  source: SpotSource;
  topic: PostflopTopic | 'all';
  street: PostflopStreet | 'all';
  mode: DrillMode;
  seconds: number;
}

/** The questions of one run, in order; null when there are no more. */
export interface QuestionSource {
  next(): Promise<JudgedSpot | null>;
}

const currentBet = (spot: PostflopSpot) => spotHand(spot)?.currentBet ?? 0;

/** Was the action the player took at the table right after all (a close spot)? */
const playedRight = (q: JudgedSpot) =>
  q.spot.played !== undefined &&
  gradePostflop(q.spot.played, q.accepted, currentBet(q.spot)) !== false;

export async function questionSource(
  settings: PostflopSettings,
  pack: RangePack,
  runner: PostflopRunner,
  due: readonly ReviewItem[],
): Promise<QuestionSource> {
  const { mode, source, topic, street } = settings;
  if (mode !== 'mistakes' && source === 'dealt') {
    const deal = () => {
      const p = runner.run({ kind: 'deal', request: { seed: newSeed(), topic, street }, pack });
      // A failure is reported when the question is asked for, not while it waits.
      p.catch(() => undefined);
      return p;
    };
    // The next question is dealt while the player thinks about this one.
    let ahead = deal();
    return {
      next: () => {
        const q = ahead;
        ahead = deal();
        return q;
      },
    };
  }
  let list: PostflopSpot[];
  if (mode === 'mistakes') list = due.flatMap((i) => queuedSpot(i) ?? []);
  else if (source === 'set') list = setSpots.ok ? shuffled(setSpots.spots.map((s) => s.spot)) : [];
  else list = shuffled(ownSpots(await db().hands.toArray()));
  return {
    next: async () => {
      for (let spot = list.shift(); spot; spot = list.shift()) {
        const q = await runner.run({ kind: 'judge', spot, answer: setSpot(spot.id)?.answer, pack });
        if (!q) continue;
        if (mode === 'mistakes') return q;
        if (topic !== 'all' && !q.topics.includes(topic)) continue;
        if (street !== 'all' && q.street !== street) continue;
        if (playedRight(q)) continue;
        return q;
      }
      return null;
    },
  };
}

function queuedSpot(item: ReviewItem): PostflopSpot | null {
  try {
    const spot = JSON.parse(item.promptRef) as PostflopSpot;
    return spotHand(spot) ? spot : null;
  } catch {
    return null;
  }
}

/** Mistakes Only items for the postflop trainer that are due now and can still be asked. */
export async function duePostflop(now = Date.now()): Promise<ReviewItem[]> {
  const all = await db().reviewQueue.where('drill').equals(POSTFLOP_QUEUE).toArray();
  return dueItems(all, now).filter((i) => queuedSpot(i) !== null);
}

/** "bet:900": the action and its amount or street total (0 when it has none). */
function answerText(a: Action): `${Action['type']}:${number}` {
  return `${a.type}:${'amount' in a ? a.amount : 'to' in a ? a.to : 0}`;
}

export interface PostflopAnswerInput {
  question: JudgedSpot;
  answer: Action | null;
  msTaken: number;
  runId: string;
  mode: DrillMode;
  coachMode: string;
  hinted: boolean;
  now: Date;
  id: string;
}

/** Grade an answer, store the attempt and update the Mistakes Only queue. */
export async function savePostflopAnswer(
  input: PostflopAnswerInput,
): Promise<boolean | 'inaccurate'> {
  const { question, answer, now } = input;
  const { spot } = question;
  const hand = spotHand(spot)!;
  const grade = gradePostflop(answer, question.accepted, hand.currentBet);
  const attempt: DrillAttempt = {
    id: input.id,
    drill: 'postflop',
    promptRef: spot.id,
    answer: answer && answerText(answer),
    correct: grade,
    result: grade === true ? 'right' : grade === false ? 'wrong' : 'inaccurate',
    msTaken: input.msTaken,
    at: now.toISOString(),
    runId: input.runId,
    mode: input.mode,
    heroPos: positions(hand)[HERO_SEAT]!,
    street: question.street,
    topics: question.topics,
    source: spot.source,
    coachMode: input.coachMode,
    hinted: input.hinted,
  };
  const d = db();
  const id = `${POSTFLOP_QUEUE}|${spot.id}`;
  const t = now.getTime();
  await d.transaction('rw', d.drillAttempts, d.reviewQueue, async () => {
    await d.drillAttempts.put(attempt);
    const queued = await d.reviewQueue.get(id);
    if (grade === true) {
      if (!queued) return;
      const next = onRight(queued, t);
      if (next) await d.reviewQueue.put(next);
      else await d.reviewQueue.delete(id);
      return;
    }
    await d.reviewQueue.put(
      onWrong(queued, { id, drill: POSTFLOP_QUEUE, promptRef: JSON.stringify(spot) }, t),
    );
  });
  return grade;
}
