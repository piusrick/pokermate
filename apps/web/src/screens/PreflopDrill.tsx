import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { handPercentile } from '@pokermate/bots';
import {
  accuracy,
  gradeAnswer,
  isFinished,
  record,
  startProgress,
  type ChartAction,
  type DrillMode,
  type DrillProgress,
  type GradeResult,
  type RangePack,
  type ReviewItem,
} from '@pokermate/trainer';
import { CoachFrame } from '../coach/CoachFrame';
import { useCoachSettings } from '../coach/settings';
import { drillDeps } from '../drills/deps';
import {
  answersFor,
  chartsFor,
  dueMistakes,
  loadPacks,
  newQuestion,
  reviewQuestion,
  saveAnswer,
  SPOT_GROUPS,
  spotText,
  type Question,
  type SpotGroup,
} from '../drills/preflop';
import { RangeGrid } from '../drills/RangeGrid';
import { Card } from '../table/Card';
import { useKeyboardShortcuts } from '../table/useKeyboardShortcuts';

const MODES: DrillMode[] = ['quick20', 'timed', 'endless', 'mistakes'];
const KEYS: Record<ChartAction, string> = { fold: 'F', call: 'C', raise: 'R', allIn: 'A' };

interface Settings {
  packId: string;
  group: SpotGroup;
  mode: DrillMode;
  seconds: number;
  borderline: number;
}

const chip = (on: boolean) =>
  `min-h-11 rounded-xl px-4 font-medium ring-1 ${
    on ? 'bg-accent text-white ring-accent' : 'bg-white text-ink ring-line hover:bg-accent-soft'
  }`;

function useSpotText() {
  const { t } = useTranslation();
  return (q: Question) => {
    const s = spotText(q.chart);
    return t(s.key, {
      ...s.values,
      pos: t(`positions.${s.values.pos}`),
      opener: s.values.opener ? t(`positions.${s.values.opener}`) : '',
    });
  };
}

function Setup({
  packs,
  due,
  initialMode,
  onStart,
}: {
  packs: RangePack[];
  due: number;
  initialMode: DrillMode;
  onStart: (s: Settings) => void;
}) {
  const { t } = useTranslation();
  const [s, setS] = useState<Settings>({
    packId: packs[0]!.id,
    group: 'all',
    mode: initialMode,
    seconds: 10,
    borderline: 1,
  });
  const set = (patch: Partial<Settings>) => setS((x) => ({ ...x, ...patch }));
  const blocked = s.mode === 'mistakes' && due === 0;
  return (
    <div className="space-y-5 rounded-2xl bg-white/90 p-5 ring-1 ring-line">
      <label className="block">
        <span className="font-semibold text-ink">{t('drills.pack')}</span>
        <select
          className="mt-1 block min-h-11 w-full rounded-xl border border-line bg-white px-3 text-ink"
          value={s.packId}
          onChange={(e) => set({ packId: e.target.value })}
        >
          {packs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-sm text-muted">{t('drills.starterNote')}</span>
      </label>
      <fieldset>
        <legend className="font-semibold text-ink">{t('drills.spots')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {SPOT_GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={s.group === g}
              className={chip(s.group === g)}
              onClick={() => set({ group: g })}
            >
              {t(`drills.groups.${g}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold text-ink">{t('drills.mode')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={s.mode === m}
              className={chip(s.mode === m)}
              onClick={() => set({ mode: m })}
            >
              {t(`drills.modes.${m}`)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">{t(`drills.modeHints.${s.mode}`, { n: due })}</p>
      </fieldset>
      {s.mode === 'timed' && (
        <label className="block">
          <span className="font-semibold text-ink">{t('drills.seconds')}</span>
          <input
            type="number"
            min={3}
            max={60}
            value={s.seconds}
            onChange={(e) =>
              set({ seconds: Math.min(60, Math.max(3, Number(e.target.value) || 10)) })
            }
            className="mt-1 block min-h-11 w-28 rounded-xl border border-line bg-white px-3 text-ink"
          />
        </label>
      )}
      {s.mode !== 'mistakes' && (
        <label className="block">
          <span className="font-semibold text-ink">{t('drills.borderline')}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.25}
            value={s.borderline}
            onChange={(e) => set({ borderline: Number(e.target.value) })}
            className="mt-2 block w-full max-w-sm accent-[var(--color-accent)]"
          />
          <span className="mt-1 block text-sm text-muted">
            {t('drills.borderlineHint', { pct: Math.round(s.borderline * 100) })}
          </span>
        </label>
      )}
      <button
        type="button"
        disabled={blocked}
        onClick={() => onStart(s)}
        className="min-h-12 rounded-xl bg-accent px-6 text-lg font-semibold text-white hover:bg-accent-strong disabled:opacity-50"
      >
        {t('drills.start')}
      </button>
    </div>
  );
}

/** The coach beside a drill question: a hint on request before answering, an explanation after. */
function DrillCoach({
  question,
  feedback,
  hinted,
  onHint,
}: {
  question: Question;
  feedback: GradeResult | null;
  hinted: boolean;
  onHint: () => void;
}) {
  const { t } = useTranslation();
  const mode = useCoachSettings((s) => s.mode);
  const explain = (r: GradeResult) => {
    const pct = Math.round((r.freqs[r.best] ?? 0) * 100);
    return t('coach.reason.chart', {
      chart: question.chart.name,
      actionWord: t(`coach.actionWord.${r.best}`),
      pct,
    });
  };
  let body;
  if (mode === 'off') body = <p className="text-sm text-muted">{t('coach.offNote')}</p>;
  else if (feedback) {
    const top = Math.round(handPercentile(question.deal.cards) * 1000) / 10;
    const mixed = Object.values(feedback.freqs).filter((f) => (f ?? 0) > 0).length > 1;
    body = (
      <div data-testid="coach-advice" className="space-y-1 text-sm text-ink">
        <p data-testid="coach-reason">{explain(feedback)}</p>
        <p className="text-muted">{t('coach.facts.topPct', { pct: top })}</p>
        {mixed && <p className="text-muted">{t('drills.mixedNote')}</p>}
      </div>
    );
  } else if (mode === 'onRequest' && !hinted)
    body = (
      <button
        type="button"
        aria-keyshortcuts="H"
        onClick={onHint}
        className="min-h-11 rounded-xl px-4 font-medium text-accent-strong ring-1 ring-accent hover:bg-accent-soft"
      >
        {t('coach.showHint')}
      </button>
    );
  else if (mode === 'onRequest') {
    const { best } = gradeAnswer(question.chart, question.deal.hand, null);
    body = (
      <p data-testid="coach-advice" className="text-sm text-ink">
        {t('drills.hint', { action: t(`drills.action.${best}`) })}
      </p>
    );
  } else body = <p className="text-sm text-muted">{t('drills.coachAfter')}</p>;
  return <CoachFrame>{body}</CoachFrame>;
}

export function PreflopDrill() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const initialMode = (MODES as string[]).includes(params.get('mode') ?? '')
    ? (params.get('mode') as DrillMode)
    : 'quick20';
  const spot = useSpotText();
  const loadCoach = useCoachSettings((s) => s.load);
  const coachMode = useCoachSettings((s) => s.mode);
  const [packs, setPacks] = useState<RangePack[] | null>(null);
  const [due, setDue] = useState<ReviewItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [progress, setProgress] = useState<DrillProgress | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState<{
    result: GradeResult;
    answer: ChartAction | null;
  } | null>(null);
  const [hinted, setHinted] = useState(false);
  const [queueLeft, setQueueLeft] = useState<ReviewItem[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const runId = useRef('');
  const askedAt = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    void loadCoach();
    void (async () => {
      setPacks(await loadPacks());
      setDue(await dueMistakes(drillDeps.now().getTime()).catch(() => []));
    })();
  }, [loadCoach]);

  const pack = useMemo(
    () => packs?.find((p) => p.id === settings?.packId) ?? null,
    [packs, settings],
  );

  const ask = useCallback((s: Settings, p: RangePack, queue: ReviewItem[]) => {
    let q: Question | null = null;
    let rest = queue;
    if (s.mode === 'mistakes') {
      while (!q && rest.length) {
        q = reviewQuestion(p, rest[0]!, drillDeps.rng);
        rest = rest.slice(1);
      }
    } else q = newQuestion(chartsFor(p, s.group), drillDeps.rng, s.borderline);
    setQueueLeft(rest);
    setQuestion(q);
    setFeedback(null);
    setHinted(false);
    askedAt.current = drillDeps.now().getTime();
    setSecondsLeft(s.mode === 'timed' ? s.seconds : null);
  }, []);

  const start = (s: Settings) => {
    const p = packs!.find((x) => x.id === s.packId)!;
    runId.current = drillDeps.id();
    setSettings(s);
    setProgress(startProgress(s.mode));
    setEnded(false);
    ask(s, p, s.mode === 'mistakes' ? due : []);
  };

  const answer = useCallback(
    async (a: ChartAction | null) => {
      if (!question || !settings || !pack || !progress || feedback || busy.current) return;
      busy.current = true;
      const now = drillDeps.now();
      try {
        const result = await saveAnswer({
          question,
          answer: a,
          msTaken: now.getTime() - askedAt.current,
          runId: runId.current,
          mode: settings.mode,
          packId: pack.id,
          coachMode,
          hinted,
          now,
          id: drillDeps.id(),
        });
        setProgress((p) => (p ? record(p, result.grade) : p));
        setFeedback({ result, answer: a });
        setSecondsLeft(null);
      } finally {
        busy.current = false;
      }
    },
    [question, settings, pack, progress, feedback, coachMode, hinted],
  );

  const [ended, setEnded] = useState(false);
  const lastAnswered =
    progress !== null &&
    feedback !== null &&
    isFinished(progress, settings?.mode === 'mistakes' ? queueLeft.length : Infinity);

  const next = useCallback(() => {
    if (!feedback || !settings || !pack) return;
    if (lastAnswered) setEnded(true);
    else ask(settings, pack, queueLeft);
  }, [feedback, settings, pack, lastAnswered, ask, queueLeft]);
  const finished = ended;

  // Timed mode: count down; running out counts as a wrong answer.
  useEffect(() => {
    if (secondsLeft === null || feedback) return;
    if (secondsLeft <= 0) {
      void answer(null);
      return;
    }
    const id = setTimeout(() => setSecondsLeft((x) => (x === null ? x : x - 1)), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft, feedback, answer]);

  const choices = question ? answersFor(question.chart) : [];
  useKeyboardShortcuts(
    {
      f: () => choices.includes('fold') && void answer('fold'),
      c: () => choices.includes('call') && void answer('call'),
      r: () => choices.includes('raise') && void answer('raise'),
      a: () => choices.includes('allIn') && void answer('allIn'),
      h: () => coachMode === 'onRequest' && setHinted(true),
      enter: next,
      ' ': next,
    },
    question !== null && !finished,
  );

  if (!packs) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;

  const header = (
    <div className="flex items-center gap-3">
      <Link to="/drills" className="text-sm font-medium text-accent-strong hover:underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('drills.preflop.title')}</h1>
    </div>
  );

  if (!settings || !progress || !question) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        {header}
        {settings && !question ? (
          <p className="text-muted">{t('drills.noQuestions')}</p>
        ) : (
          <Setup packs={packs} due={due.length} initialMode={initialMode} onStart={start} />
        )}
      </div>
    );
  }

  const acc = accuracy(progress);
  const total =
    settings.mode === 'quick20' || settings.mode === 'timed'
      ? 20
      : settings.mode === 'mistakes'
        ? due.length
        : null;

  if (finished) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        {header}
        <div className="rounded-2xl bg-white/90 p-6 ring-1 ring-line" data-testid="drill-result">
          <h2 className="text-xl font-bold text-ink">{t('drills.done')}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ['asked', progress.asked],
                ['correct', progress.correct],
                ['inaccurate', progress.inaccurate],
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
              onClick={() => start(settings)}
            >
              {t('drills.again')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded-xl px-5 font-medium text-ink ring-1 ring-line"
              onClick={() => {
                setSettings(null);
                setQuestion(null);
                void dueMistakes(drillDeps.now().getTime()).then(setDue);
              }}
            >
              {t('drills.changeSettings')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fb = feedback;
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {header}
      <div
        className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted"
        data-testid="drill-status"
      >
        <span>
          {total === null
            ? t('drills.questionN', { n: progress.asked + (fb ? 0 : 1) })
            : t('drills.questionOf', { n: progress.asked + (fb ? 0 : 1), total })}
        </span>
        <span>{t('drills.streak', { n: progress.streak })}</span>
        <span>
          {t('drills.stat.accuracy')}: {acc === null ? '–' : `${acc}%`}
        </span>
        {secondsLeft !== null && (
          <span
            role="timer"
            data-testid="drill-timer"
            className={`font-semibold ${secondsLeft <= 3 ? 'text-red-700' : 'text-ink'}`}
          >
            {t('drills.secondsLeft', { n: secondsLeft })}
          </span>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/90 p-5 ring-1 ring-line">
            <p className="text-lg font-semibold text-ink" data-testid="drill-spot">
              {spot(question)}
            </p>
            <div
              className="mt-3 flex gap-2"
              data-testid="drill-hand"
              data-hand={question.deal.hand}
            >
              <Card card={question.deal.cards[0]} size="lg" />
              <Card card={question.deal.cards[1]} size="lg" />
            </div>
            <div
              className="mt-4 flex flex-wrap gap-2"
              role="group"
              aria-label={t('drills.yourAction')}
            >
              {choices.map((a) => (
                <button
                  key={a}
                  type="button"
                  disabled={fb !== null}
                  aria-keyshortcuts={KEYS[a]}
                  onClick={() => void answer(a)}
                  className={`min-h-12 min-w-28 rounded-xl px-4 font-semibold ring-1 disabled:opacity-60 ${
                    fb?.answer === a
                      ? 'bg-ink text-white ring-ink'
                      : 'bg-white text-ink ring-line hover:bg-accent-soft'
                  }`}
                >
                  {t(
                    `drills.answer.${question.chart.spot.actionBefore === '' ? 'open' : question.chart.spot.actionBefore === '3bet' ? 'vs3bet' : 'vsOpen'}.${a}`,
                  )}{' '}
                  <span className="text-xs text-muted">({KEYS[a]})</span>
                </button>
              ))}
            </div>
          </div>
          {fb && (
            <div
              className="rounded-2xl bg-white/90 p-5 ring-1 ring-line"
              data-testid="drill-feedback"
            >
              <p
                data-testid="drill-grade"
                data-grade={String(fb.result.grade)}
                className={`text-lg font-bold ${
                  fb.result.grade === true
                    ? 'text-emerald-700'
                    : fb.result.grade === 'inaccurate'
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {fb.answer === null
                  ? t('drills.grade.timeout')
                  : t(
                      `drills.grade.${fb.result.grade === true ? 'right' : fb.result.grade === false ? 'wrong' : 'inaccurate'}`,
                    )}
              </p>
              <p className="mt-1 text-ink">
                {t('drills.best', { action: t(`drills.action.${fb.result.best}`) })}{' '}
                <span className="text-muted" data-testid="drill-freqs">
                  (
                  {Object.entries(fb.result.freqs)
                    .filter(([, f]) => (f ?? 0) > 0)
                    .map(([a, f]) => `${t(`drills.action.${a}`)} ${Math.round((f ?? 0) * 100)}%`)
                    .join(' · ')}
                  )
                </span>
              </p>
              <div className="mt-3 max-w-xl">
                <RangeGrid chart={question.chart} highlight={question.deal.hand} />
              </div>
              <button
                type="button"
                autoFocus
                onClick={next}
                className="mt-4 min-h-12 rounded-xl bg-accent px-6 font-semibold text-white hover:bg-accent-strong"
              >
                {lastAnswered ? t('drills.finish') : t('drills.next')}
              </button>
            </div>
          )}
        </div>
        <aside className="space-y-3">
          <DrillCoach
            question={question}
            feedback={fb?.result ?? null}
            hinted={hinted}
            onHint={() => setHinted(true)}
          />
        </aside>
      </div>
    </div>
  );
}
