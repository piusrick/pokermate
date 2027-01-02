import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { Action } from '@pokermate/shared';
import { legalActions, playerView, positions, type HandState } from '@pokermate/engine';
import {
  POSTFLOP_STREETS,
  POSTFLOP_TOPICS,
  gradePostflop,
  spotHand,
  type JudgedSpot,
} from '@pokermate/coach';
import {
  accuracy,
  isFinished,
  record,
  startProgress,
  type DrillMode,
  type DrillProgress,
  type ReviewItem,
} from '@pokermate/trainer';
import { CoachFrame } from '../coach/CoachFrame';
import { Suggestion } from '../coach/CoachPanel';
import { useCoachSettings } from '../coach/settings';
import { ActionLog } from '../drills/ActionLog';
import { drillDeps } from '../drills/deps';
import { useRangePacks } from '../drills/packs';
import {
  duePostflop,
  explanationFor,
  questionSource,
  savePostflopAnswer,
  setSpots,
  SPOT_SOURCES,
  type PostflopSettings,
  type QuestionSource,
} from '../drills/postflop';
import { postflopRunner, type PostflopRunner } from '../drills/postflopRunner';
import { presets, sizedAction } from '../game/presets';
import { HERO_SEAT } from '../game/setup';
import { chip } from '../settings/ui';
import { Card } from '../table/Card';
import { SeatNamesContext, useFormatAmount } from '../table/format';
import { useKeyboardShortcuts } from '../table/useKeyboardShortcuts';

const MODES: DrillMode[] = ['quick20', 'timed', 'endless', 'mistakes'];
const DEFAULT_SECONDS = 30;
const panel = 'rounded-2xl bg-panel/90 p-5 ring-1 ring-line';

interface Choice {
  key: string;
  action: Action;
  /** Size in words ("1/2 pot"), for bets and raises. */
  size?: string;
}

/** Fold, check or call, then the bet or raise sizes; the same sizes as at the table. */
function choicesFor(hand: HandState, sizeText: (key: string) => string): Choice[] {
  const legal = legalActions(hand)!;
  const out: Choice[] = [];
  if (!legal.canCheck) out.push({ key: 'F', action: { type: 'fold' } });
  if (legal.canCheck) out.push({ key: 'C', action: { type: 'check' } });
  else if (legal.call) out.push({ key: 'C', action: { type: 'call', amount: legal.call.amount } });
  const seen = new Set<number>();
  for (const p of presets(playerView(hand, HERO_SEAT), legal)) {
    // Small stacks squeeze several sizes into one; show the all-in only once.
    const action = p.allIn ? sizedAction(legal, Infinity) : sizedAction(legal, p.to);
    const to = 'to' in action ? action.to : 'amount' in action ? action.amount : 0;
    if (seen.has(to) || (action.type === 'allIn' && !p.allIn)) continue;
    seen.add(to);
    out.push({
      key: String(seen.size),
      action,
      ...(p.allIn ? {} : { size: sizeText(p.labelKey) }),
    });
  }
  return out;
}

function useActionText(bigBlind: number) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  return (a: Action) =>
    t(`coach.suggest.${a.type}`, {
      amount: 'amount' in a ? fmt(a.amount) : 'to' in a ? fmt(a.to) : '',
    });
}

function Setup({
  due,
  initial,
  onStart,
}: {
  due: number;
  initial: PostflopSettings;
  onStart: (s: PostflopSettings) => void;
}) {
  const { t } = useTranslation();
  const [s, setS] = useState(initial);
  const set = (patch: Partial<PostflopSettings>) => setS((x) => ({ ...x, ...patch }));
  const choose = <T extends string>(
    legend: string,
    values: readonly T[],
    value: T,
    label: (v: T) => string,
    onPick: (v: T) => void,
  ) => (
    <fieldset>
      <legend className="font-semibold text-ink">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            className={chip(value === v)}
            onClick={() => onPick(v)}
          >
            {label(v)}
          </button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className={`${panel} space-y-5`}>
      <p className="text-sm text-muted">{t('drills.postflop.note')}</p>
      <div>
        {choose(
          t('drills.mode'),
          MODES,
          s.mode,
          (m) => t(`drills.modes.${m}`),
          (mode) => set({ mode }),
        )}
        <p className="mt-2 text-sm text-muted">{t(`drills.modeHints.${s.mode}`, { n: due })}</p>
      </div>
      {s.mode === 'timed' && (
        <label className="block">
          <span className="font-semibold text-ink">{t('drills.seconds')}</span>
          <input
            type="number"
            min={5}
            max={120}
            value={s.seconds}
            onChange={(e) =>
              set({
                seconds: Math.min(120, Math.max(5, Number(e.target.value) || DEFAULT_SECONDS)),
              })
            }
            className="mt-1 block min-h-11 w-28 rounded-xl border border-line bg-panel px-3 text-ink"
          />
        </label>
      )}
      {s.mode !== 'mistakes' && (
        <>
          <div>
            {choose(
              t('drills.postflop.source'),
              SPOT_SOURCES,
              s.source,
              (v) => t(`drills.postflop.sources.${v}`),
              (source) => set({ source }),
            )}
            <p className="mt-2 text-sm text-muted">
              {t(`drills.postflop.sourceHints.${s.source}`)}
            </p>
            {s.source === 'set' && !setSpots.ok && (
              <p role="alert" className="mt-2 text-red-700">
                {t('drills.postflop.badFile', { error: setSpots.error })}
              </p>
            )}
          </div>
          {choose(
            t('drills.postflop.topic'),
            ['all', ...POSTFLOP_TOPICS] as const,
            s.topic,
            (v) => t(`drills.postflop.topics.${v}`),
            (topic) => set({ topic }),
          )}
          {choose(
            t('drills.postflop.street'),
            ['all', ...POSTFLOP_STREETS] as const,
            s.street,
            (v) => t(v === 'all' ? 'drills.postflop.allStreets' : `spot.stages.${v}`),
            (street) => set({ street }),
          )}
        </>
      )}
      <button
        type="button"
        disabled={s.mode === 'mistakes' && due === 0}
        onClick={() => onStart(s)}
        className="min-h-12 rounded-xl bg-accent px-6 text-lg font-semibold text-white hover:bg-accent-deep disabled:opacity-50"
      >
        {t('drills.start')}
      </button>
    </div>
  );
}

/** The coach beside a question: a hint on request before answering, the reasons after. */
function TrainerCoach({
  question,
  bigBlind,
  currentBet,
  answered,
  hinted,
  onHint,
}: {
  question: JudgedSpot;
  bigBlind: number;
  currentBet: number;
  answered: boolean;
  hinted: boolean;
  onHint: () => void;
}) {
  const { t } = useTranslation();
  const mode = useCoachSettings((s) => s.mode);
  let body;
  if (mode === 'off') body = <p className="text-sm text-muted">{t('coach.offNote')}</p>;
  else if (answered || (mode === 'onRequest' && hinted))
    body = (
      <>
        {question.ownerAnswer &&
          gradePostflop(question.advice.play, question.accepted, currentBet) === false && (
            <p className="mb-2 text-sm text-amber-700">{t('drills.postflop.coachDiffers')}</p>
          )}
        <Suggestion advice={question.advice} bigBlind={bigBlind} />
      </>
    );
  else if (mode === 'onRequest')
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
  else body = <p className="text-sm text-muted">{t('drills.coachAfter')}</p>;
  return <CoachFrame>{body}</CoachFrame>;
}

/** The hand as the player sees it: cards, board, pot, stacks, opponents and the action so far. */
function SpotView({ question, hand }: { question: JudgedSpot; hand: HandState }) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const view = playerView(hand, HERO_SEAT);
  const pos = positions(hand);
  const me = view.players.find((p) => p.seat === HERO_SEAT)!;
  const others = view.players.filter((p) => p.seat !== HERO_SEAT && !p.folded);
  const facts: [string, string, string][] = [
    ['pot', t('drills.postflop.pot'), fmt(view.pot)],
    ['call', t('drills.postflop.toCall'), view.legal!.toCall ? fmt(view.legal!.toCall) : '–'],
    ['stack', t('drills.postflop.yourStack'), fmt(me.stack)],
  ];
  return (
    <>
      <p className="text-lg font-semibold text-ink" data-testid="drill-spot">
        {t('drills.postflop.where', {
          street: t(`spot.stages.${question.street}`),
          pos: t(`positions.${pos[HERO_SEAT]}`),
        })}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
        <div role="group" aria-label={t('spot.yourCards')}>
          <p className="mb-1 text-sm text-muted">{t('spot.yourCards')}</p>
          <div className="flex gap-1.5" data-testid="drill-hand">
            {question.spot.heroCards.map((c) => (
              <Card key={c} card={c} />
            ))}
          </div>
        </div>
        <div role="group" aria-label={t('spot.board')}>
          <p className="mb-1 text-sm text-muted">{t('spot.board')}</p>
          <div className="flex gap-1.5" data-testid="drill-board">
            {view.board.map((c) => (
              <Card key={c} card={c} />
            ))}
          </div>
        </div>
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
        {facts.map(([id, label, value]) => (
          <div key={id}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-lg font-bold text-ink" data-testid={`postflop-${id}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm font-medium text-ink">{t('drills.postflop.against')}</p>
      <ul className="text-sm text-ink" data-testid="postflop-opponents">
        {others.map((p) => (
          <li key={p.seat}>
            {t('drills.postflop.opponent', {
              pos: t(`positions.${pos[p.seat]}`),
              style: t(`bots.profiles.${question.spot.styles[p.seat] ?? 'regular'}`),
              stack: fmt(p.stack),
            })}
          </li>
        ))}
      </ul>
    </>
  );
}

export function PostflopDrill() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const [initial, setInitial] = useState<PostflopSettings>(() => {
    const pick = <T extends string>(name: string, values: readonly T[], other: T) =>
      values.find((v) => v === params.get(name)) ?? other;
    return {
      mode: pick('mode', MODES, 'quick20'),
      source: pick('source', SPOT_SOURCES, 'dealt'),
      topic: pick('topic', ['all', ...POSTFLOP_TOPICS], 'all'),
      street: pick('street', ['all', ...POSTFLOP_STREETS], 'all'),
      seconds: DEFAULT_SECONDS,
    };
  });
  const loadCoach = useCoachSettings((s) => s.load);
  const coachMode = useCoachSettings((s) => s.mode);
  const [due, setDue] = useState<ReviewItem[] | null>(null);
  const [settings, setSettings] = useState<PostflopSettings | null>(null);
  const [progress, setProgress] = useState<DrillProgress | null>(null);
  const [question, setQuestion] = useState<JudgedSpot | null>(null);
  const [feedback, setFeedback] = useState<{
    grade: boolean | 'inaccurate';
    answer: Action | null;
  } | null>(null);
  const [status, setStatus] = useState<'setup' | 'loading' | 'asking' | 'done' | 'failed'>('setup');
  const [total, setTotal] = useState<number | null>(null);
  const [hinted, setHinted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const runner = useRef<PostflopRunner | null>(null);
  const source = useRef<QuestionSource | null>(null);
  const runId = useRef('');
  const askedAt = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    void loadCoach();
    void useRangePacks.getState().load();
    void duePostflop(drillDeps.now().getTime())
      .catch(() => [])
      .then(setDue);
    return () => {
      runner.current?.stop();
      runner.current = null;
    };
  }, [loadCoach]);

  const ask = useCallback(async (s: PostflopSettings, run: string) => {
    setStatus('loading');
    setSecondsLeft(null);
    try {
      const q = await source.current!.next();
      // The player has left this run in the meantime.
      if (runId.current !== run) return;
      setQuestion(q);
      setFeedback(null);
      setHinted(false);
      askedAt.current = drillDeps.now().getTime();
      setSecondsLeft(q && s.mode === 'timed' ? s.seconds : null);
      setStatus(q ? 'asking' : 'done');
    } catch {
      if (runId.current === run) setStatus('failed');
    }
  }, []);

  const start = async (s: PostflopSettings) => {
    const run = drillDeps.id();
    runId.current = run;
    setSettings(s);
    setInitial(s);
    setQuestion(null);
    setProgress(startProgress(s.mode));
    setStatus('loading');
    try {
      runner.current ??= postflopRunner();
      const items = s.mode === 'mistakes' ? await duePostflop(drillDeps.now().getTime()) : [];
      setTotal(s.mode === 'mistakes' ? items.length : s.mode === 'endless' ? null : 20);
      source.current = await questionSource(
        s,
        useRangePacks.getState().active,
        runner.current,
        items,
      );
    } catch {
      if (runId.current === run) setStatus('failed');
      return;
    }
    await ask(s, run);
  };

  const toSetup = () => {
    runId.current = '';
    setSettings(null);
    setStatus('setup');
    void duePostflop(drillDeps.now().getTime())
      .catch(() => [])
      .then(setDue);
  };

  const answer = useCallback(
    async (a: Action | null) => {
      if (!question || !settings || status !== 'asking' || feedback || busy.current) return;
      busy.current = true;
      const now = drillDeps.now();
      try {
        const grade = await savePostflopAnswer({
          question,
          answer: a,
          msTaken: now.getTime() - askedAt.current,
          runId: runId.current,
          mode: settings.mode,
          coachMode,
          hinted,
          now,
          id: drillDeps.id(),
        });
        setProgress((p) => (p ? record(p, grade) : p));
        setFeedback({ grade, answer: a });
        setSecondsLeft(null);
      } finally {
        busy.current = false;
      }
    },
    [question, settings, status, feedback, coachMode, hinted],
  );

  const last =
    progress !== null &&
    feedback !== null &&
    isFinished(progress, settings?.mode === 'mistakes' ? (total ?? 0) - progress.asked : Infinity);

  const next = useCallback(() => {
    if (!feedback || !settings || status !== 'asking') return;
    if (last) setStatus('done');
    else void ask(settings, runId.current);
  }, [feedback, settings, status, last, ask]);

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

  const hand = useMemo(() => (question ? spotHand(question.spot) : null), [question]);
  const names = useMemo(() => (hand ? (positions(hand) as Record<number, string>) : null), [hand]);
  const choices = useMemo(() => (hand ? choicesFor(hand, (k) => t(k)) : []), [hand, t]);
  const actionText = useActionText(hand?.bigBlind ?? 1);
  const fmt = useFormatAmount(hand?.bigBlind ?? 1);

  useKeyboardShortcuts(
    {
      ...Object.fromEntries(choices.map((c) => [c.key.toLowerCase(), () => void answer(c.action)])),
      h: () => coachMode === 'onRequest' && setHinted(true),
      enter: next,
      ' ': next,
    },
    status === 'asking',
  );

  const header = (
    <div className="flex flex-wrap items-center gap-3">
      <Link to="/drills" className="text-sm font-medium text-accent-strong hover:underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('drills.postflop.title')}</h1>
    </div>
  );
  const narrow = 'mx-auto max-w-3xl space-y-4 p-4 sm:p-6';
  const settingsButton = (
    <button
      type="button"
      className="min-h-11 rounded-xl px-5 font-medium text-ink ring-1 ring-line"
      onClick={toSetup}
    >
      {t('drills.changeSettings')}
    </button>
  );

  if (status === 'setup' || !settings || !progress)
    return (
      <div className={narrow}>
        {header}
        {due && <Setup due={due.length} initial={initial} onStart={(s) => void start(s)} />}
      </div>
    );

  if (status === 'failed' || (status === 'done' && progress.asked === 0))
    return (
      <div className={narrow}>
        {header}
        <div className={`${panel} space-y-4`}>
          <p role="status" className="text-ink" data-testid="drill-none">
            {t(
              status === 'failed'
                ? 'drills.postflop.failed'
                : settings.source === 'own' && settings.mode !== 'mistakes'
                  ? 'drills.postflop.noOwn'
                  : 'drills.noQuestions',
            )}
          </p>
          {settingsButton}
        </div>
      </div>
    );

  const acc = accuracy(progress);
  if (status === 'done')
    return (
      <div className={narrow}>
        {header}
        <div className={panel} data-testid="drill-result">
          <h2 className="text-xl font-bold text-ink">{t('drills.done')}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['asked', 'correct', 'inaccurate', 'bestStreak'] as const).map((k) => (
              <div key={k} className="rounded-xl bg-accent-soft/50 p-3">
                <dt className="text-sm text-muted">{t(`drills.stat.${k}`)}</dt>
                <dd className="text-2xl font-bold text-ink" data-testid={`drill-${k}`}>
                  {progress[k]}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-lg text-ink">
            {t('drills.stat.accuracy')}:{' '}
            <strong data-testid="drill-accuracy">{acc === null ? '–' : `${acc}%`}</strong>
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {settings.mode !== 'mistakes' && (
              <button
                type="button"
                className="min-h-11 rounded-xl bg-accent px-5 font-semibold text-white"
                onClick={() => void start(settings)}
              >
                {t('drills.again')}
              </button>
            )}
            {settingsButton}
          </div>
        </div>
      </div>
    );

  if (!question || !hand)
    return (
      <div className={narrow}>
        {header}
        <p role="status" className="p-8 text-center text-muted">
          {t('drills.postflop.dealing')}
        </p>
      </div>
    );

  const fb = feedback;
  const why = explanationFor(question.spot.id, i18n.language)?.replace(
    /(\d+(?:\.\d+)?)bb/g,
    (_, n) => fmt(Number(n) * hand.bigBlind),
  );
  // The other kinds of play that are just as good; other sizes of the same play are not listed.
  const also = question.accepted.filter(
    (a, i, all) => a.type !== all[0]!.type && all.findIndex((x) => x.type === a.type) === i,
  );
  const n = progress.asked + (fb ? 0 : 1);
  return (
    <SeatNamesContext.Provider value={names}>
      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        {header}
        <div
          className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted"
          data-testid="drill-status"
        >
          <span>
            {total === null ? t('drills.questionN', { n }) : t('drills.questionOf', { n, total })}
          </span>
          <span>{t('drills.streak', { n: progress.streak })}</span>
          <span>
            {t('drills.stat.accuracy')}: {acc === null ? '–' : `${acc}%`}
          </span>
          {secondsLeft !== null && (
            <span
              role="timer"
              data-testid="drill-timer"
              className={`font-semibold ${secondsLeft <= 5 ? 'text-red-700' : 'text-ink'}`}
            >
              {t('drills.secondsLeft', { n: secondsLeft })}
            </span>
          )}
          {settings.mode === 'endless' && progress.asked > 0 && (
            <button
              type="button"
              className="min-h-11 font-medium text-accent-strong underline"
              onClick={() => {
                runId.current = '';
                setStatus('done');
              }}
            >
              {t('drills.postflop.stop')}
            </button>
          )}
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-4">
            <div className={panel}>
              <SpotView question={question} hand={hand} />
              <div
                className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
                role="group"
                aria-label={t('drills.yourAction')}
              >
                {choices.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    disabled={fb !== null || status !== 'asking'}
                    aria-keyshortcuts={c.key}
                    onClick={() => void answer(c.action)}
                    className={`min-h-12 min-w-28 rounded-xl px-2 py-1 sm:px-4 font-semibold ring-1 disabled:opacity-60 ${
                      fb?.answer === c.action
                        ? 'bg-ink text-panel ring-ink'
                        : 'bg-panel text-ink ring-line hover:bg-accent-soft'
                    }`}
                  >
                    {actionText(c.action)}{' '}
                    <span className={`text-xs ${fb?.answer === c.action ? '' : 'text-muted'}`}>
                      {c.size}
                      <span className="hidden sm:inline"> ({c.key})</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {fb && (
              <div className={panel} data-testid="drill-feedback">
                <p
                  data-testid="drill-grade"
                  data-grade={String(fb.grade)}
                  className={`text-lg font-bold ${
                    fb.grade === true
                      ? 'text-emerald-700'
                      : fb.grade === 'inaccurate'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {fb.grade === 'inaccurate'
                    ? t('drills.postflop.inaccurate')
                    : t(
                        `drills.grade.${fb.answer === null ? 'timeout' : fb.grade ? 'right' : 'wrong'}`,
                      )}
                </p>
                <p className="mt-1 text-ink" data-testid="drill-best">
                  {t('drills.best', { action: actionText(question.accepted[0]!) })}
                </p>
                {also.length > 0 && (
                  <p className="mt-1 text-ink" data-testid="drill-close">
                    {t('drills.postflop.close', { action: also.map(actionText).join(' / ') })}
                  </p>
                )}
                {question.spot.played && (
                  <p className="mt-1 text-muted">
                    {t('drills.postflop.played', { action: actionText(question.spot.played) })}
                  </p>
                )}
                {why && (
                  <p className="mt-3 text-ink" data-testid="drill-why">
                    {why}
                  </p>
                )}
                <button
                  type="button"
                  autoFocus
                  disabled={status !== 'asking'}
                  onClick={next}
                  className="mt-4 min-h-12 rounded-xl bg-accent px-6 font-semibold text-white hover:bg-accent-deep disabled:opacity-60"
                >
                  {last ? t('drills.finish') : t('drills.next')}
                </button>
              </div>
            )}
          </div>
          <aside className="space-y-3">
            <TrainerCoach
              question={question}
              bigBlind={hand.bigBlind}
              currentBet={hand.currentBet}
              answered={fb !== null}
              hinted={hinted}
              onHint={() => setHinted(true)}
            />
            <div className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
              <h2 className="text-sm font-semibold text-ink">{t('spot.actionSoFar')}</h2>
              <ActionLog hand={hand} knownBoard={question.spot.board} />
            </div>
          </aside>
        </div>
      </div>
    </SeatNamesContext.Provider>
  );
}
