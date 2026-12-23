import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { Action, Card, Position } from '@pokermate/shared';
import { legalActions, positions } from '@pokermate/engine';
import { PROFILE_IDS } from '@pokermate/bots';
import { Suggestion } from '../coach/CoachPanel';
import { CoachFrame } from '../coach/CoachFrame';
import { heroAdvice } from '../coach/advice';
import { readCards } from '../drills/equityCalc';
import { useRangePacks } from '../drills/packs';
import { db } from '../db/database';
import {
  BOARD_AT,
  buildSpot,
  importHand,
  positionsFor,
  SPOT_SIZES,
  STAGES,
  type ImportedHand,
  type SpotSize,
  type Stage,
} from '../drills/spot';
import { BIG_BLIND, HERO_SEAT, MAX_STACK_BB, MIN_STACK_BB } from '../game/setup';
import { chip, input, quiet, section } from '../settings/ui';
import { CardField } from '../drills/CardField';
import { useHandEntries, type HandEntry } from '../table/handLines';
import { Card as PlayingCard } from '../table/Card';
import { SeatNamesContext, useFormatAmount } from '../table/format';

type InputError = 'heroCards' | 'board' | 'overlap' | null;

/** Spot analyser: enter a hand and the action so far, and see what the coach suggests and why. */
export function SpotAnalyser() {
  const [params] = useSearchParams();
  const id = params.get('hand');
  return id ? <FromHistory key={id} id={id} /> : <SpotEditor key="empty" />;
}

/** "Analyse this hand" in History: the same screen, filled in from a hand played here. */
function FromHistory({ id }: { id: string }) {
  const { t } = useTranslation();
  const [hand, setHand] = useState<ImportedHand | null | 'missing'>(null);
  useEffect(() => {
    let live = true;
    void db()
      .hands.get(id)
      .then((h) => {
        if (live) setHand((h && importHand(h)) ?? 'missing');
      });
    return () => {
      live = false;
    };
  }, [id]);
  if (hand === null) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;
  if (hand === 'missing')
    return (
      <div className="p-8 text-center">
        <h1 className="text-lg text-ink">{t('replayer.notFound')}</h1>
        <Link to="/history" className="mt-4 inline-block text-accent-strong underline">
          {t('replayer.back')}
        </Link>
      </div>
    );
  return <SpotEditor from={hand} />;
}

function SpotEditor({ from }: { from?: ImportedHand }) {
  const { t } = useTranslation();
  const [tableSize, setTableSize] = useState<SpotSize>(6);
  const [heroPosition, setHeroPosition] = useState<Position>('CO');
  const [heroText, setHeroText] = useState(from?.heroCards.join(' ') ?? '');
  const [boardText, setBoardText] = useState(from?.board.join(' ') ?? '');
  const [stackBb, setStackBb] = useState(100);
  const [style, setStyle] = useState('regular');
  const [actions, setActions] = useState<Action[]>(
    // A hand from History opens at the player's last decision.
    () => from?.actions.slice(0, from.decisions.at(-1)) ?? [],
  );
  const [sizeBb, setSizeBb] = useState('');
  const pack = useRangePacks((s) => s.active);
  useEffect(() => {
    if (!useRangePacks.getState().loaded) void useRangePacks.getState().load();
  }, []);

  const places = useMemo(() => positionsFor(tableSize), [tableSize]);
  const position = places.includes(heroPosition) ? heroPosition : places[0]!;

  const parsed = useMemo((): { error: InputError; hero?: [Card, Card]; board?: Card[] } => {
    const hero = readCards(heroText);
    if (!hero || hero.length !== 2 || hero[0] === hero[1]) return { error: 'heroCards' };
    const board = boardText.trim() ? readCards(boardText) : [];
    if (!board || board.length > 5 || [1, 2].includes(board.length)) return { error: 'board' };
    const all = [...hero, ...board];
    if (new Set(all).size !== all.length) return { error: 'overlap' };
    return { error: null, hero: hero as [Card, Card], board };
  }, [heroText, boardText]);

  const spot = useMemo(
    () =>
      parsed.error
        ? null
        : buildSpot(
            {
              tableSize,
              heroPosition: position,
              heroCards: parsed.hero!,
              board: parsed.board!,
              stackBb,
              style,
              table: from?.table,
            },
            actions,
          ),
    [parsed, tableSize, position, stackBb, style, actions, from],
  );

  const reset = () => setActions([]);
  // Cards typed in ahead of the betting: they are on screen, but the hand has not reached them.
  const boardAhead =
    !!spot && spot.hand.status === 'betting' && spot.knownBoard.length > BOARD_AT[spot.stage];

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6">
      <Link
        to={from ? '/history' : '/drills'}
        className="text-sm font-medium text-accent-strong underline"
      >
        ← {t(from ? 'replayer.back' : 'drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('spot.title')}</h1>
      <p className="text-muted">{t('spot.intro')}</p>

      <section aria-labelledby="spot-setup" className={`${section} space-y-4`}>
        <h2 id="spot-setup" className="text-lg font-semibold text-ink">
          {t('spot.setup')}
        </h2>
        {from ? (
          <Decisions from={from} at={actions.length} onPick={setActions} />
        ) : (
          <>
            <fieldset>
              <legend className="mb-2 font-semibold text-ink">{t('setup.tableSize')}</legend>
              <div className="flex flex-wrap gap-2">
                {SPOT_SIZES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={tableSize === n}
                    className={chip(tableSize === n)}
                    onClick={() => {
                      setTableSize(n);
                      reset();
                    }}
                  >
                    {t(`setup.sizes.${n}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 font-semibold text-ink">{t('spot.position')}</legend>
              <div className="flex flex-wrap gap-2">
                {places.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={position === p}
                    className={chip(position === p)}
                    onClick={() => {
                      setHeroPosition(p);
                      reset();
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <CardField
            label={t('spot.heroCards')}
            value={heroText}
            onChange={setHeroText}
            max={2}
            used={readCards(boardText) ?? []}
            slots={[{ key: 'hero', count: 2 }]}
          />
          <CardField
            label={t('spot.board')}
            value={boardText}
            onChange={setBoardText}
            max={5}
            used={readCards(heroText) ?? []}
            slots={(['flop', 'turn', 'river'] as const).map((s) => {
              const later = !!spot && STAGES.indexOf(s) > STAGES.indexOf(spot.stage);
              return {
                key: s,
                count: s === 'flop' ? 3 : 1,
                caption: t(`spot.stages.${s}`),
                note:
                  later && (parsed.board?.length ?? 0) >= BOARD_AT[s]
                    ? t('spot.notYet')
                    : undefined,
                dim: later,
                current: spot?.stage === s,
              };
            })}
          />
          {!from && (
            <>
              <label className="flex flex-col font-semibold text-ink">
                {t('spot.stack', { bb: stackBb, chips: stackBb * BIG_BLIND })}
                <input
                  type="range"
                  min={MIN_STACK_BB}
                  max={MAX_STACK_BB}
                  step={10}
                  value={stackBb}
                  onChange={(e) => {
                    setStackBb(Number(e.target.value));
                    reset();
                  }}
                  className="mt-2 h-11 accent-[var(--color-accent)]"
                />
              </label>
              <label className="flex flex-col font-semibold text-ink">
                {t('spot.style')}
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className={`${input} mt-1`}
                >
                  {PROFILE_IDS.map((id) => (
                    <option key={id} value={id}>
                      {t(`bots.profiles.${id}`)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
        {spot && boardAhead && (
          <p
            role="status"
            data-testid="board-ahead"
            className="rounded-xl bg-amber-100 px-3 py-2 text-amber-900"
          >
            {t('spot.ahead', { stage: t(`spot.stages.${spot.stage}`) })}
          </p>
        )}
        {/* Nothing entered yet is not a mistake: say what to do first, without the red. */}
        {!heroText.trim() && !boardText.trim() ? (
          <p className="text-muted">{t('spot.start')}</p>
        ) : (
          parsed.error && (
            <p role="alert" className="text-red-700">
              {t(`spot.errors.${parsed.error}`)}
            </p>
          )
        )}
      </section>

      {spot && (
        <SpotBody
          spot={spot}
          style={style}
          known={from?.styles}
          pack={pack}
          boardAhead={boardAhead}
          sizeBb={sizeBb}
          setSizeBb={setSizeBb}
          onAct={(a) => setActions([...spot.actions, a])}
          onUndo={() => setActions(spot.actions.slice(0, -1))}
          onClear={reset}
        />
      )}
    </div>
  );
}

/** The player's decisions in a hand from History, each with what they did; pick one to analyse. */
function Decisions({
  from,
  at,
  onPick,
}: {
  from: ImportedHand;
  at: number;
  onPick: (actions: Action[]) => void;
}) {
  const { t } = useTranslation();
  const { hand } = useMemo(
    () =>
      buildSpot(
        {
          tableSize: 6,
          heroPosition: 'BTN',
          heroCards: from.heroCards,
          board: from.board,
          stackBb: 100,
          style: '',
          table: from.table,
        },
        from.actions,
      ),
    [from],
  );
  const mine = useHandEntries({ ...hand, result: null }).filter(
    (e) => e.kind === 'action' && e.seat === HERO_SEAT,
  );
  return (
    <div className="space-y-2" data-testid="spot-decisions">
      <p className="text-muted">{t('spot.fromHistory')}</p>
      {mine.length === 0 ? (
        <p className="text-ink">{t('spot.noDecisions')}</p>
      ) : (
        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('spot.decisions')}</legend>
          <div className="flex flex-wrap gap-2">
            {mine.map((e, i) => {
              const before = from.decisions[i]!;
              return (
                <button
                  key={before}
                  type="button"
                  aria-pressed={at === before}
                  className={chip(at === before)}
                  onClick={() => onPick(from.actions.slice(0, before))}
                >
                  {t(`spot.stages.${e.street}`)} · {e.text}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <Link
        to="/drills/spot"
        className="inline-block text-sm font-medium text-accent-strong underline"
      >
        {t('spot.startEmpty')}
      </Link>
    </div>
  );
}

function SpotBody({
  spot,
  style,
  known,
  pack,
  boardAhead,
  sizeBb,
  setSizeBb,
  onAct,
  onUndo,
  onClear,
}: {
  spot: ReturnType<typeof buildSpot>;
  style: string;
  /** Styles by seat for a hand from History; other seats use `style`. */
  known: Record<number, string> | undefined;
  pack: ReturnType<typeof useRangePacks.getState>['active'];
  boardAhead: boolean;
  sizeBb: string;
  setSizeBb: (s: string) => void;
  onAct: (a: Action) => void;
  onUndo: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const { hand, stage, needsBoard, knownBoard } = spot;
  const pos = positions(hand);
  const names = useMemo(
    () => Object.fromEntries(Object.entries(pos).map(([s, p]) => [s, p])) as Record<number, string>,
    [pos],
  );
  const styles = useMemo(
    () =>
      Object.fromEntries(hand.players.map((p) => [p.seat, known?.[p.seat] ?? style])) as Record<
        number,
        string
      >,
    [hand.players, style, known],
  );
  const heroTurn = hand.status === 'betting' && hand.toAct === HERO_SEAT && !needsBoard;
  const advice = useMemo(
    () => (heroTurn ? heroAdvice(hand, styles, pack) : null),
    [heroTurn, hand, styles, pack],
  );
  return (
    <SeatNamesContext.Provider value={names}>
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <section aria-labelledby="spot-action" className={section}>
          <h2 id="spot-action" className="text-lg font-semibold text-ink">
            {t('spot.action')}
          </h2>
          <StageBar stage={stage} />
          <div className="mt-3 flex gap-1" aria-label={t('spot.yourCards')} role="group">
            {hand.players
              .find((p) => p.seat === HERO_SEAT)!
              .hole.map((c) => (
                <PlayingCard key={c} card={c} />
              ))}
          </div>
          <ActionLog hand={hand} knownBoard={knownBoard} />
          {needsBoard && stage !== 'preflop' ? (
            <p role="status" className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-amber-900">
              {t(`spot.needsBoard.${stage}`)}
            </p>
          ) : hand.status !== 'betting' ? (
            <p className="mt-3 text-muted">{t('spot.handOver')}</p>
          ) : (
            <NextAction
              hand={hand}
              name={names[hand.toAct!] ?? ''}
              sizeBb={sizeBb}
              setSizeBb={setSizeBb}
              onAct={onAct}
            />
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={quiet}
              onClick={onUndo}
              disabled={spot.actions.length === 0}
            >
              {t('spot.undo')}
            </button>
            <button
              type="button"
              className={quiet}
              onClick={onClear}
              disabled={spot.actions.length === 0}
            >
              {t('spot.clear')}
            </button>
          </div>
        </section>
        <div data-testid="spot-coach">
          <CoachFrame>
            {advice ? (
              <>
                <p
                  data-testid="advice-stage"
                  className="mb-2 rounded-lg bg-accent-soft px-2 py-1 text-sm font-semibold text-accent-strong"
                >
                  {t('spot.adviceFor', { stage: t(`spot.stages.${stage}`) })}
                </p>
                <Suggestion advice={advice} bigBlind={hand.bigBlind} />
                {boardAhead && (
                  <p className="mt-2 text-sm text-amber-900">{t('spot.adviceAhead')}</p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted">{t('spot.coachWaiting')}</p>
            )}
          </CoachFrame>
        </div>
      </div>
    </SeatNamesContext.Provider>
  );
}

function ActionLog({
  hand,
  knownBoard,
}: {
  hand: ReturnType<typeof buildSpot>['hand'];
  knownBoard: readonly Card[];
}) {
  const { t } = useTranslation();
  // Only what the user entered: the other players' cards are unknown here, so the engine's
  // made-up run-out, showdown and winner are left out.
  const entries = useHandEntries({
    ...hand,
    board: hand.board.slice(0, knownBoard.length),
    result: null,
  });
  const stages = STAGES.filter((s) => entries.some((e) => e.street === s));
  return (
    <div
      role="group"
      aria-label={t('spot.actionSoFar')}
      className="mt-3 space-y-3 text-sm text-ink"
      data-testid="spot-log"
    >
      {stages.map((s) => (
        <section key={s} data-testid={`log-${s}`}>
          <div className="flex items-center gap-2 border-b border-line pb-1">
            <h3 className="font-semibold text-accent-strong">{t(`spot.stages.${s}`)}</h3>
            <span className="flex gap-0.5">
              {hand.board.slice(s === 'flop' ? 0 : BOARD_AT[s] - 1, BOARD_AT[s]).map((c) => (
                <PlayingCard key={c} card={c} size="xs" />
              ))}
            </span>
          </div>
          <ol className="mt-1 space-y-1">
            {entries
              .filter((e) => e.street === s && e.kind !== 'street')
              .map((e, i) => (
                <li key={i} className={LINE_STYLE[lineTone(e)]}>
                  {e.text}
                </li>
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

const LINE_STYLE = {
  quiet: 'px-2 text-muted',
  call: 'rounded-lg bg-accent-soft px-2 py-1 font-semibold text-ink',
  raise: 'rounded-lg bg-amber-100 px-2 py-1 font-semibold text-amber-900',
} as const;

function lineTone(e: HandEntry): keyof typeof LINE_STYLE {
  if (e.type === 'bet' || e.type === 'raise' || e.type === 'allIn') return 'raise';
  return e.type === 'call' || e.type === 'check' ? 'call' : 'quiet';
}

/** Before the flop, flop, turn, river, with the stage being played picked out. */
function StageBar({ stage }: { stage: Stage }) {
  const { t } = useTranslation();
  const now = STAGES.indexOf(stage);
  return (
    <ol
      aria-label={t('spot.stagesLabel')}
      data-testid="stage-bar"
      className="mt-2 grid grid-cols-4 gap-1 text-center text-sm"
    >
      {STAGES.map((s, i) => (
        <li
          key={s}
          aria-current={i === now ? 'step' : undefined}
          className={`flex items-center justify-center rounded-lg px-1 py-2 ${
            i === now
              ? 'bg-accent font-bold text-white'
              : i < now
                ? 'bg-accent-soft font-medium text-accent-strong'
                : 'text-muted ring-1 ring-line'
          }`}
        >
          {i === now ? t('spot.now', { stage: t(`spot.stages.${s}`) }) : t(`spot.stages.${s}`)}
        </li>
      ))}
    </ol>
  );
}

const actButton =
  'min-h-12 rounded-xl px-5 text-base font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
const ACT = {
  fold: `${actButton} bg-panel text-red-700 ring-2 ring-red-700`,
  call: `${actButton} bg-accent text-white hover:bg-accent-deep`,
  raise: `${actButton} bg-amber-100 text-amber-900 ring-2 ring-amber-700 hover:bg-amber-200`,
};

function NextAction({
  hand,
  name,
  sizeBb,
  setSizeBb,
  onAct,
}: {
  hand: ReturnType<typeof buildSpot>['hand'];
  name: string;
  sizeBb: string;
  setSizeBb: (s: string) => void;
  onAct: (a: Action) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const legal = legalActions(hand)!;
  const hero = hand.toAct === HERO_SEAT;
  const sized = legal.bet ?? legal.raise;
  const amount = Math.round(Number(sizeBb) * hand.bigBlind);
  const amountOk =
    sized !== null && Number.isFinite(amount) && amount >= sized.min && amount <= sized.max;
  const doSize = () => {
    if (!amountOk) return;
    onAct(legal.bet ? { type: 'bet', amount } : { type: 'raise', to: amount });
    setSizeBb('');
  };
  return (
    <div
      className="mt-4 space-y-3 rounded-2xl border-2 border-accent bg-accent-soft p-4"
      data-testid="spot-next"
    >
      <p className="text-xl font-bold text-ink">
        {hero ? t('spot.heroToAct') : t('spot.toAct', { name })}
      </p>
      <p className="text-sm text-muted">{t('spot.enterAction')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ACT.fold} onClick={() => onAct({ type: 'fold' })}>
          {t('spot.fold')}
        </button>
        {legal.canCheck && (
          <button type="button" className={ACT.call} onClick={() => onAct({ type: 'check' })}>
            {t('spot.check')}
          </button>
        )}
        {legal.call && (
          <button
            type="button"
            className={ACT.call}
            onClick={() => onAct({ type: 'call', amount: legal.call!.amount })}
          >
            {t('spot.call', { amount: fmt(legal.call.amount) })}
          </button>
        )}
        {legal.allIn && (
          <button
            type="button"
            className={ACT.raise}
            onClick={() => onAct({ type: 'allIn', to: legal.allIn!.to })}
          >
            {t('spot.allIn', { amount: fmt(legal.allIn.to) })}
          </button>
        )}
      </div>
      {sized && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            doSize();
          }}
        >
          <label className="flex flex-col text-sm font-semibold text-ink">
            {t(legal.bet ? 'spot.betSize' : 'spot.raiseSize', {
              min: Math.ceil((sized.min / hand.bigBlind) * 10) / 10,
              max: Math.floor((sized.max / hand.bigBlind) * 10) / 10,
            })}
            <input
              inputMode="decimal"
              value={sizeBb}
              onChange={(e) => setSizeBb(e.target.value)}
              className={`${input} mt-1 w-28`}
            />
          </label>
          <button type="submit" className={ACT.raise} disabled={!amountOk}>
            {t(legal.bet ? 'spot.bet' : 'spot.raise')}
          </button>
        </form>
      )}
    </div>
  );
}
