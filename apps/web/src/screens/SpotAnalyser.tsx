import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Action, Card, Position } from '@pokermate/shared';
import { legalActions, positions } from '@pokermate/engine';
import { PROFILE_IDS } from '@pokermate/bots';
import { Suggestion } from '../coach/CoachPanel';
import { CoachFrame } from '../coach/CoachFrame';
import { heroAdvice } from '../coach/advice';
import { readCards } from '../drills/equityCalc';
import { useRangePacks } from '../drills/packs';
import { buildSpot, positionsFor, SPOT_SIZES, type SpotSize } from '../drills/spot';
import { BIG_BLIND, HERO_SEAT, MAX_STACK_BB, MIN_STACK_BB } from '../game/setup';
import { chip, input, primary, quiet, section } from '../settings/ui';
import { CardField } from '../drills/CardField';
import { useHandLines } from '../table/handLines';
import { Card as PlayingCard } from '../table/Card';
import { SeatNamesContext, useFormatAmount } from '../table/format';

type InputError = 'heroCards' | 'board' | 'overlap' | null;

/** Spot analyser: enter a hand and the action so far, and see what the coach suggests and why. */
export function SpotAnalyser() {
  const { t } = useTranslation();
  const [tableSize, setTableSize] = useState<SpotSize>(6);
  const [heroPosition, setHeroPosition] = useState<Position>('CO');
  const [heroText, setHeroText] = useState('Ah Qd');
  const [boardText, setBoardText] = useState('');
  const [stackBb, setStackBb] = useState(100);
  const [style, setStyle] = useState('regular');
  const [actions, setActions] = useState<Action[]>([]);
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
            },
            actions,
          ),
    [parsed, tableSize, position, stackBb, style, actions],
  );

  const reset = () => setActions([]);

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6">
      <Link to="/drills" className="text-sm font-medium text-accent-strong underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('spot.title')}</h1>
      <p className="text-muted">{t('spot.intro')}</p>

      <section aria-labelledby="spot-setup" className={`${section} space-y-4`}>
        <h2 id="spot-setup" className="text-lg font-semibold text-ink">
          {t('spot.setup')}
        </h2>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <CardField
            label={t('spot.heroCards')}
            value={heroText}
            onChange={setHeroText}
            max={2}
            used={readCards(boardText) ?? []}
          />
          <CardField
            label={t('spot.board')}
            value={boardText}
            onChange={setBoardText}
            max={5}
            used={readCards(heroText) ?? []}
            placeholder="Kd 7s 2c"
          />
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
        </div>
        <p className="text-sm text-muted">{t('spot.cardsHint')}</p>
        {parsed.error && (
          <p role="alert" className="text-red-700">
            {t(`spot.errors.${parsed.error}`)}
          </p>
        )}
      </section>

      {spot && (
        <SpotBody
          spot={spot}
          style={style}
          pack={pack}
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

function SpotBody({
  spot,
  style,
  pack,
  sizeBb,
  setSizeBb,
  onAct,
  onUndo,
  onClear,
}: {
  spot: ReturnType<typeof buildSpot>;
  style: string;
  pack: ReturnType<typeof useRangePacks.getState>['active'];
  sizeBb: string;
  setSizeBb: (s: string) => void;
  onAct: (a: Action) => void;
  onUndo: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const { hand, needsBoard, knownBoard } = spot;
  const pos = positions(hand);
  const names = useMemo(
    () => Object.fromEntries(Object.entries(pos).map(([s, p]) => [s, p])) as Record<number, string>,
    [pos],
  );
  const styles = useMemo(
    () => Object.fromEntries(hand.players.map((p) => [p.seat, style])) as Record<number, string>,
    [hand.players, style],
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
          <div className="mt-2 flex gap-1" aria-label={t('spot.yourCards')} role="group">
            {hand.players
              .find((p) => p.seat === HERO_SEAT)!
              .hole.map((c) => (
                <PlayingCard key={c} card={c} />
              ))}
          </div>
          <ActionLog hand={hand} knownBoard={knownBoard} />
          {needsBoard ? (
            <p role="status" className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-amber-900">
              {t('spot.needsBoard', { count: hand.board.length })}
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
              <Suggestion advice={advice} bigBlind={hand.bigBlind} />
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
  const lines = useHandLines({
    ...hand,
    board: hand.board.slice(0, knownBoard.length),
    result: null,
  });
  return (
    <ol
      aria-label={t('spot.actionSoFar')}
      className="mt-3 space-y-0.5 text-sm text-ink"
      data-testid="spot-log"
    >
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ol>
  );
}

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
    <div className="mt-3 space-y-2" data-testid="spot-next">
      <p className="font-semibold text-ink">
        {hero ? t('spot.heroToAct') : t('spot.toAct', { name })}
      </p>
      <p className="text-sm text-muted">{t('spot.enterAction')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={quiet} onClick={() => onAct({ type: 'fold' })}>
          {t('spot.fold')}
        </button>
        {legal.canCheck && (
          <button type="button" className={quiet} onClick={() => onAct({ type: 'check' })}>
            {t('spot.check')}
          </button>
        )}
        {legal.call && (
          <button
            type="button"
            className={quiet}
            onClick={() => onAct({ type: 'call', amount: legal.call!.amount })}
          >
            {t('spot.call', { amount: fmt(legal.call.amount) })}
          </button>
        )}
        {legal.allIn && (
          <button
            type="button"
            className={quiet}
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
          <button type="submit" className={primary} disabled={!amountOk}>
            {t(legal.bet ? 'spot.bet' : 'spot.raise')}
          </button>
        </form>
      )}
    </div>
  );
}
