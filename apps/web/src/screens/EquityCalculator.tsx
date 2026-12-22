import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MAX_PLAYERS, type CalcProblem } from '@pokermate/equity';
import type { Card } from '@pokermate/shared';
import {
  calcRunner,
  readCards,
  readPlayer,
  type CalcProgress,
  type CalcRunner,
  type InputProblem,
} from '../drills/equityCalc';
import { drillDeps } from '../drills/deps';
import { input, primary, quiet, section } from '../settings/ui';
import { CardField } from '../drills/CardField';

const TRIALS = [10_000, 50_000, 100_000, 250_000] as const;

type Problem =
  | { kind: 'input'; problem: InputProblem; player: number | 'board' | 'dead' }
  | { kind: 'calc'; problem: CalcProblem };

/** Equity calculator (docs/SPEC.md F8): hands or ranges, board and dead cards, in a worker. */
export function EquityCalculator() {
  const { t, i18n } = useTranslation();
  const num = (n: number) => new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en').format(n);
  const [players, setPlayers] = useState(['AsKs', 'QQ,JJ,AKo,AQs']);
  const [board, setBoard] = useState('');
  const [dead, setDead] = useState('');
  const [trials, setTrials] = useState<number>(50_000);
  const [progress, setProgress] = useState<CalcProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const runner = useRef<CalcRunner | null>(null);

  useEffect(() => () => runner.current?.cancel(), []);

  const run = () => {
    setProblem(null);
    setCancelled(false);
    setProgress(null);
    const read = players.map(readPlayer);
    const bad = read.findIndex((r) => 'problem' in r);
    if (bad >= 0) {
      const r = read[bad] as { problem: InputProblem };
      setProblem({ kind: 'input', problem: r.problem, player: bad + 1 });
      return;
    }
    const b = board.trim() ? readCards(board) : [];
    if (!b) return setProblem({ kind: 'input', problem: 'badCards', player: 'board' });
    const d = dead.trim() ? readCards(dead) : [];
    if (!d) return setProblem({ kind: 'input', problem: 'badCards', player: 'dead' });
    runner.current?.cancel();
    runner.current = calcRunner();
    setRunning(true);
    runner.current.start(
      {
        request: {
          players: read.map(
            (r) => (r as { player: import('@pokermate/equity').CalcPlayer }).player,
          ),
          board: b,
          dead: d,
        },
        trials,
        seed: drillDeps.id().replace(/-/g, '').padEnd(32, '0').slice(0, 32),
      },
      (m) => {
        if (m.kind === 'problem') {
          setProblem({ kind: 'calc', problem: m.problem });
          setRunning(false);
          return;
        }
        setProgress(m.progress);
        if (m.progress.done) setRunning(false);
      },
    );
  };

  const cancel = () => {
    runner.current?.cancel();
    setRunning(false);
    setCancelled(true);
  };

  const where = (p: number | 'board' | 'dead') =>
    p === 'board'
      ? t('equity.board')
      : p === 'dead'
        ? t('equity.dead')
        : t('equity.player', { n: p });

  /** Cards typed or picked in every field but one, so the picker cannot pick them twice. */
  const usedExcept = (field: number | 'board' | 'dead'): Card[] => [
    ...players.flatMap((p, j) => (j === field ? [] : (readCards(p) ?? []))),
    ...(field === 'board' ? [] : (readCards(board) ?? [])),
    ...(field === 'dead' ? [] : (readCards(dead) ?? [])),
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-6">
      <Link to="/drills" className="text-sm font-medium text-accent-strong underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('equity.title')}</h1>
      <p className="text-muted">{t('equity.intro')}</p>

      <form
        className={`${section} space-y-4`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!running) run();
        }}
      >
        {players.map((p, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <CardField
                label={t('equity.player', { n: i + 1 })}
                value={p}
                onChange={(v) => setPlayers(players.map((x, j) => (j === i ? v : x)))}
                max={2}
                used={usedExcept(i)}
                placeholder={t('equity.playerPlaceholder')}
              />
            </div>
            {players.length > 2 && (
              <button
                type="button"
                className={quiet}
                aria-label={t('equity.removePlayer', { n: i + 1 })}
                onClick={() => setPlayers(players.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {players.length < MAX_PLAYERS && (
          <button type="button" className={quiet} onClick={() => setPlayers([...players, ''])}>
            {t('equity.addPlayer')}
          </button>
        )}
        <p className="text-sm text-muted">{t('equity.playerHint')}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <CardField
            label={t('equity.board')}
            value={board}
            onChange={setBoard}
            max={5}
            used={usedExcept('board')}
            placeholder="Kd 7s 2c"
          />
          <CardField
            label={t('equity.dead')}
            value={dead}
            onChange={setDead}
            max={10}
            used={usedExcept('dead')}
          />
          <label className="flex flex-col font-semibold text-ink">
            {t('equity.trials')}
            <select
              value={trials}
              onChange={(e) => setTrials(Number(e.target.value))}
              className={`${input} mt-1`}
            >
              {TRIALS.map((n) => (
                <option key={n} value={n}>
                  {num(n)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-sm text-muted">{t('equity.trialsHint')}</p>
        <div className="flex gap-2">
          <button type="submit" className={primary} disabled={running}>
            {t('equity.run')}
          </button>
          {running && (
            <button type="button" className={quiet} onClick={cancel}>
              {t('equity.cancel')}
            </button>
          )}
        </div>
      </form>

      {problem && (
        <p role="alert" className="text-red-700">
          {problem.kind === 'input'
            ? t(`equity.errors.${problem.problem}`, { where: where(problem.player) })
            : t(`equity.errors.${problem.problem}`)}
        </p>
      )}

      <section aria-labelledby="eq-result" aria-live="polite" className={section}>
        <h2 id="eq-result" className="text-lg font-semibold text-ink">
          {t('equity.result')}
        </h2>
        {running && !progress && <p className="mt-2 text-muted">{t('equity.working')}</p>}
        {cancelled && <p className="mt-2 text-muted">{t('equity.cancelled')}</p>}
        {progress && (
          <>
            <p className="mt-1 text-sm text-muted" data-testid="eq-method">
              {progress.exact
                ? t('equity.exact', { n: num(progress.samples) })
                : t(progress.done ? 'equity.monteCarlo' : 'equity.monteCarloRunning', {
                    n: num(progress.samples),
                    total: num(trials),
                  })}
            </p>
            <ul className="mt-3 space-y-2">
              {progress.equity.map((e, i) => {
                const pct = Math.round(e * 1000) / 10;
                return (
                  <li key={i}>
                    <div className="flex justify-between text-sm text-ink">
                      <span className="truncate font-mono">
                        {t('equity.player', { n: i + 1 })}: {players[i]}
                      </span>
                      <span className="font-semibold" data-testid={`eq-${i + 1}`}>
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div
                      className="mt-1 h-3 rounded-full bg-accent-soft"
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      aria-label={t('equity.player', { n: i + 1 })}
                    >
                      <div className="h-3 rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
