import type { EquityRange, OddsGrade, OddsQuestion } from '@pokermate/trainer';
import { gradeOdds } from '@pokermate/trainer';
import { db, type DrillAttempt } from '../db/database';
import { recordOddsReview } from './mistakes';
import type { RangePack } from '@pokermate/trainer';

/** Opening ranges from a pack, used as villain ranges in the equity drill ("UTG open" and so on). */
export function equityRanges(pack: RangePack): EquityRange[] {
  return pack.charts
    .filter((c) => c.spot.actionBefore === '')
    .map((c) => ({
      id: c.id,
      classes: c.cells
        .filter((x) => (x.freqs.raise ?? 0) + (x.freqs.allIn ?? 0) > 0)
        .map((x) => x.hand),
    }))
    .filter((r) => r.classes.length > 0);
}

/** A short, stable description of a question, kept with the stored answer. */
export function oddsPromptRef(q: OddsQuestion): string {
  switch (q.drill) {
    case 'outs':
      return `${q.hero.join('')}|${q.board.join('')}`;
    case 'potOdds':
      return `${q.pot}|${q.bet}`;
    case 'equity':
      return `${q.hero.join('')}|${q.board.join('')}|${'hand' in q.villain ? q.villain.hand.join('') : q.villain.rangeId}`;
    case 'rule24':
      return `${q.outs}|${q.street}`;
    case 'combos':
      return `${q.hand}|${q.board.join('')}`;
  }
}

export interface OddsAnswerInput {
  question: OddsQuestion;
  answer: number | null;
  msTaken: number;
  runId: string;
  mode: string;
  coachMode: string;
  now: Date;
  id: string;
}

/** Grade an odds-drill answer and store it. */
export async function saveOddsAnswer(input: OddsAnswerInput): Promise<OddsGrade> {
  const grade = gradeOdds(input.question, input.answer);
  const attempt: DrillAttempt = {
    id: input.id,
    drill: input.question.drill,
    promptRef: oddsPromptRef(input.question),
    answer: input.answer,
    correct: grade.correct,
    result: grade.correct ? 'right' : 'wrong',
    msTaken: input.msTaken,
    at: input.now.toISOString(),
    runId: input.runId,
    mode: input.mode,
    coachMode: input.coachMode,
  };
  await db().drillAttempts.put(attempt);
  await recordOddsReview(input.question, attempt.promptRef, grade.correct, input.now.getTime());
  return grade;
}
