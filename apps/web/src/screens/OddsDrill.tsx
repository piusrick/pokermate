import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import {
  accuracy,
  countOuts,
  isFinished,
  ODDS_DRILLS,
  oddsQuestion,
  record,
  startProgress,
  type DrillProgress,
  type OddsDrill as OddsDrillKind,
  type OddsGrade,
  type OddsQuestion,
} from '@pokermate/trainer';
import { CoachFrame } from '../coach/CoachFrame';
import { useCoachSettings } from '../coach/settings';
import { useRangePacks } from '../drills/packs';
import { drillDeps } from '../drills/deps';
import { equityRanges, saveOddsAnswer } from '../drills/odds';
import { dueOddsMistakes } from '../drills/mistakes';
import { Card } from '../table/Card';
import { cardText } from '../table/format';

type RunMode = 'quick20' | 'endless' | 'mistakes';
const RUN_MODES: RunMode[] = ['quick20', 'endless', 'mistakes'];

const chip = (on: boolean) =>
  `min-h-11 rounded-xl px-4 font-medium ring-1 ${
    on ? 'bg-accent text-white ring-accent' : 'bg-panel text-ink ring-line hover:bg-accent-soft'
  }`;

const one = (x: number) => Math.round(x * 10) / 10;
const isPercent = (d: OddsDrillKind) => d === 'potOdds' || d === 'equity' || d === 'rule24';

function Cards({ cards, label }: { cards: readonly string[]; label: string }) {
  return (
    <div>
      <p className="text-sm text-muted">{label}</p>
      <div className="mt-1 flex gap-1.5">
        {cards.map((c) => (
          <Card key={c} card={c as never} />
        ))}
      </div>
    </div>
  );
}

/** The question in words and cards. */
function Prompt({ q, rangeName }: { q: OddsQuestion; rangeName: (id: string) => string }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en');
  switch (q.drill) {
    case 'outs':
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-6">
            <Cards cards={q.hero} label={t('odds.yourHand')} />
            <Cards cards={q.board} label={t('odds.board')} />
          </div>
          <p className="text-lg font-semibold text-ink">{t('odds.ask.outs')}</p>
        </div>
      );
    case 'potOdds':
      return (
        <p className="text-lg font-semibold text-ink">
          {t('odds.ask.potOdds', { pot: fmt.format(q.pot), bet: fmt.format(q.bet) })}
        </p>
      );
    case 'equity':
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-6">
            <Cards cards={q.hero} label={t('odds.yourHand')} />
            {'hand' in q.villain ? (
              <Cards cards={q.villain.hand} label={t('odds.theirHand')} />
            ) : (
              <div>
                <p className="text-sm text-muted">{t('odds.theirRange')}</p>
                <p className="mt-1 font-semibold text-ink">{rangeName(q.villain.rangeId)}</p>
              </div>
            )}
            <Cards cards={q.board} label={t('odds.board')} />
          </div>
          <p className="text-lg font-semibold text-ink">{t('odds.ask.equity')}</p>
        </div>
      );
    case 'rule24':
      return (
        <p className="text-lg font-semibold text-ink">
          {t(`odds.ask.rule24.${q.street}`, { outs: q.outs })}
        </p>
      );
    case 'combos':
      return (
        <div className="space-y-3">
          <Cards cards={q.board} label={t('odds.board')} />
          <p className="text-lg font-semibold text-ink">
            {t('odds.ask.combos', {
              hand:
                q.hand.length === 2 && q.hand[0] !== q.hand[1]
                  ? t('odds.anyHand', { hand: q.hand })
                  : q.hand,
            })}
          </p>
        </div>
      );
  }
}

/** The workings behind the right answer. */
function Workings({ q, g }: { q: OddsQuestion; g: OddsGrade }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en');
  switch (q.drill) {
    case 'outs': {
      const { outs, clean } = countOuts(q.hero, q.board);
      const dirty = outs.filter((c) => !clean.includes(c));
      return (
        <>
          <p>{t('odds.why.outs', { cards: clean.map(cardText).join(' ') })}</p>
          {dirty.length > 0 && (
            <p className="text-muted">
              {t('odds.why.notClean', { cards: dirty.map(cardText).join(' ') })}
            </p>
          )}
          <p className="text-muted">{t('odds.why.outsRule')}</p>
        </>
      );
    }
    case 'potOdds':
      return (
        <p>
          {t('odds.why.potOdds', {
            bet: fmt.format(q.bet),
            pot: fmt.format(q.pot),
            total: fmt.format(q.pot + q.bet),
            pct: one(g.expected),
          })}
        </p>
      );
    case 'equity':
      return <p>{t('odds.why.equity', { pct: one(g.expected) })}</p>;
    case 'rule24':
      return (
        <p>
          {t(`odds.why.rule24.${q.street}`, {
            outs: q.outs,
            shortcut: g.shortcut,
            exact: one(g.expected),
          })}
        </p>
      );
    case 'combos':
      return <p>{t('odds.why.combos', { n: g.expected })}</p>;
  }
}

export function OddsDrill() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const first = (ODDS_DRILLS as readonly string[]).includes(params.get('drill') ?? '')
    ? (params.get('drill') as OddsDrillKind)
    : 'outs';
  const [drill, setDrill] = useState<OddsDrillKind>(first);
  const [runMode, setRunMode] = useState<RunMode>(
    params.get('mode') === 'mistakes' ? 'mistakes' : 'quick20',
  );
  // Mistakes Only: the odds questions due again, asked in order.
  const [queue, setQueue] = useState<OddsQuestion[] | null>(null);
  useEffect(() => {
    let live = true;
    void dueOddsMistakes(drillDeps.now().getTime()).then((q) => live && setQueue(q));
    return () => {
      live = false;
    };
  }, []);
  const coachMode = useCoachSettings((s) => s.mode);
  const loadCoach = useCoachSettings((s) => s.load);
  const pack = useRangePacks((s) => s.active);
  const loadPacks = useRangePacks((s) => s.load);
  const ranges = useMemo(() => equityRanges(pack), [pack]);
  const rangeName = (id: string) => pack.charts.find((c) => c.id === id)?.name ?? id;

  const [progress, setProgress] = useState<DrillProgress | null>(null);
  const [question, setQuestion] = useState<OddsQuestion | null>(null);
  const [value, setValue] = useState('');
  const [grade, setGrade] = useState<{ g: OddsGrade; answer: number | null } | null>(null);
  const [ended, setEnded] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const runId = useRef('');
  const askedAt = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    void loadCoach();
    void loadPacks();
  }, [loadCoach, loadPacks]);

  const ask = useCallback(
    (d: OddsDrillKind) => {
      setQuestion(oddsQuestion(d, drillDeps.rng, ranges));
      setValue('');
      setGrade(null);
      setElapsed(0);
      askedAt.current = drillDeps.now().getTime();
    },
    [ranges],
  );

  const askFromQueue = (q: OddsQuestion[]) => {
    const [head, ...rest] = q;
    if (!head) return;
    setQueue(rest);
    setQuestion(head);
    setValue('');
    setGrade(null);
    setElapsed(0);
    askedAt.current = drillDeps.now().getTime();
  };

  const start = () => {
    runId.current = drillDeps.id();
    setProgress(startProgress(runMode));
    setEnded(false);
    if (runMode === 'mistakes') askFromQueue(queue ?? []);
    else ask(drill);
  };

  // A per-question timer that counts up while the question is open.
  useEffect(() => {
    if (!question || grade) return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [question, grade]);

  const submit = async () => {
    if (!question || grade || busy.current) return;
    const n = value.trim() === '' ? null : Number(value.replace(',', '.'));
    if (n !== null && !Number.isFinite(n)) return;
    busy.current = true;
    const now = drillDeps.now();
    try {
      const g = await saveOddsAnswer({
        question,
        answer: n,
        msTaken: now.getTime() - askedAt.current,
        runId: runId.current,
        mode: runMode,
        coachMode,
        now,
        id: drillDeps.id(),
      });
      setProgress((p) => (p ? record(p, g.correct) : p));
      setGrade({ g, answer: n });
    } finally {
      busy.current = false;
    }
  };

  const last =
    progress !== null &&
    grade !== null &&
    isFinished(progress, runMode === 'mistakes' ? (queue?.length ?? 0) : Infinity);
  const next = () => {
    if (!grade) return;
    if (last) setEnded(true);
    else if (runMode === 'mistakes') askFromQueue(queue ?? []);
    else ask(drill);
  };

  const header = (
    <div className="flex items-center gap-3">
      <Link to="/drills" className="text-sm font-medium text-accent-strong hover:underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('odds.title')}</h1>
    </div>
  );

  if (!progress || !question) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        {header}
        <div className="space-y-5 rounded-2xl bg-panel/90 p-5 ring-1 ring-line">
          <fieldset>
            <legend className="font-semibold text-ink">{t('odds.pick')}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {ODDS_DRILLS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={drill === d}
                  className={chip(drill === d)}
                  onClick={() => setDrill(d)}
                >
                  {t(`odds.drills.${d}`)}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted">{t(`odds.hints.${drill}`)}</p>
          </fieldset>
          <fieldset>
            <legend className="font-semibold text-ink">{t('drills.mode')}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {RUN_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={runMode === m}
                  className={chip(runMode === m)}
                  onClick={() => setRunMode(m)}
                >
                  {t(`drills.modes.${m}`)}
                </button>
              ))}
            </div>
            {runMode === 'mistakes' && (
              <p className="mt-2 text-sm text-muted" data-testid="odds-due">
                {t('odds.mistakesDue', { count: queue?.length ?? 0 })}
              </p>
            )}
          </fieldset>
          <button
            type="button"
            onClick={start}
            disabled={runMode === 'mistakes' && !queue?.length}
            className="min-h-12 rounded-xl bg-accent px-6 text-lg font-semibold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {t('drills.start')}
          </button>
        </div>
      </div>
    );
  }

  const acc = accuracy(progress);
  if (ended) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        {header}
        <div className="rounded-2xl bg-panel/90 p-6 ring-1 ring-line" data-testid="drill-result">
          <h2 className="text-xl font-bold text-ink">{t('drills.done')}</h2>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {(
              [
                ['asked', progress.asked],
                ['correct', progress.correct],
                ['bestStreak', progress.bestStreak],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-accent-soft/50 p-3">
                <dt className="text-sm text-muted">{t(`drills.stat.${k}`)}</dt>
                <dd className="text-2xl font-bold text-ink" data-testid={`drill-${k}`}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-lg text-ink">
            {t('drills.stat.accuracy')}:{' '}
            <strong data-testid="drill-accuracy">{acc === null ? '–' : `${acc}%`}</strong>
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded-xl bg-accent px-5 font-semibold text-white"
              onClick={start}
            >
              {t('drills.again')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded-xl px-5 font-medium text-ink ring-1 ring-line"
              onClick={() => {
                setProgress(null);
                setQuestion(null);
              }}
            >
              {t('drills.changeSettings')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unit = isPercent(question.drill) ? '%' : '';
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {header}
      <div
        className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted"
        data-testid="drill-status"
      >
        <span className="font-medium text-ink">{t(`odds.drills.${question.drill}`)}</span>
        <span>
          {runMode === 'quick20'
            ? t('drills.questionOf', { n: progress.asked + (grade ? 0 : 1), total: 20 })
            : t('drills.questionN', { n: progress.asked + (grade ? 0 : 1) })}
        </span>
        <span data-testid="drill-streak">{t('drills.streak', { n: progress.streak })}</span>
        <span data-testid="drill-running-accuracy">
          {t('drills.stat.accuracy')}: {acc === null ? '–' : `${acc}%`}
        </span>
        <span role="timer" data-testid="drill-timer">
          {t('odds.elapsed', { n: elapsed })}
        </span>
        {runMode === 'endless' && (
          <button
            type="button"
            className="ml-auto min-h-9 rounded-lg px-3 font-medium text-ink ring-1 ring-line"
            onClick={() => setEnded(true)}
          >
            {t('odds.finish')}
          </button>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <div className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line" data-testid="odds-question">
            <Prompt q={question} rangeName={rangeName} />
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (grade) next();
                else void submit();
              }}
            >
              <label className="block">
                <span className="text-sm text-muted">
                  {isPercent(question.drill) ? t('odds.answerPct') : t('odds.answerCount')}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  autoFocus
                  value={value}
                  disabled={grade !== null}
                  onChange={(e) => setValue(e.target.value)}
                  className="mt-1 block min-h-12 w-32 rounded-xl border border-line bg-panel px-3 text-lg text-ink"
                />
              </label>
              {!grade ? (
                <button
                  type="submit"
                  className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-white hover:bg-accent-deep"
                >
                  {t('odds.check')}
                </button>
              ) : (
                <button
                  type="submit"
                  autoFocus
                  className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-white hover:bg-accent-deep"
                >
                  {last ? t('drills.finish') : t('drills.next')}
                </button>
              )}
            </form>
          </div>
          {grade && (
            <div
              className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
              data-testid="drill-feedback"
            >
              <p
                data-testid="drill-grade"
                data-grade={String(grade.g.correct)}
                className={`text-lg font-bold ${grade.g.correct ? 'text-emerald-700' : 'text-red-700'}`}
              >
                {grade.g.correct ? t('drills.grade.right') : t('drills.grade.wrong')}
              </p>
              <p className="mt-1 text-ink" data-testid="odds-expected">
                {t('odds.answerWas', { value: `${one(grade.g.expected)}${unit}` })}
                {grade.g.tolerance > 0 && (
                  <span className="text-muted">
                    {' '}
                    {t('odds.tolerance', { n: grade.g.tolerance })}
                  </span>
                )}
              </p>
              {grade.g.shortcut !== undefined && (
                <p className="text-ink" data-testid="odds-shortcut">
                  {t('odds.shortcutWas', { value: `${grade.g.shortcut}%` })}
                </p>
              )}
            </div>
          )}
        </div>
        <aside>
          <CoachFrame>
            {coachMode === 'off' ? (
              <p className="text-sm text-muted">{t('coach.offNote')}</p>
            ) : grade ? (
              <div data-testid="coach-advice" className="space-y-1 text-sm text-ink">
                <Workings q={question} g={grade.g} />
              </div>
            ) : (
              <p className="text-sm text-muted">{t('drills.coachAfter')}</p>
            )}
          </CoachFrame>
        </aside>
      </div>
    </div>
  );
}
