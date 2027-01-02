import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { replaySteps } from '@pokermate/engine';
import { db } from '../db/database';
import { useGame } from '../game/store';
import type { StoredHand } from '../game/summary';
import { formatResult, formatWhen, heroNet } from '../history/filters';
import { HandLog } from '../table/HandLog';
import { HeroSeatContext, SeatNamesContext } from '../table/format';
import { TableView } from '../table/TableView';
import { replayView, STREETS, streetStep } from '../replayer/steps';

export function Replayer() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  // My leaks opens a hand at the decision it is about.
  const startAt = Number(params.get('step')) || 0;
  const navigate = useNavigate();
  const [hand, setHand] = useState<StoredHand | null | 'missing'>(null);
  const [step, setStep] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);
  const [practiceError, setPracticeError] = useState(false);

  useEffect(() => {
    let live = true;
    void db()
      .hands.get(id)
      .then((h) => {
        if (!live) return;
        setHand(h ?? 'missing');
        setNotes(h?.notes ?? '');
        setStep(h ? Math.min(h.actions.length, Math.max(0, Math.floor(startAt))) : 0);
      });
    return () => {
      live = false;
    };
  }, [id, startAt]);

  const states = useMemo(() => (hand && hand !== 'missing' ? replaySteps(hand) : []), [hand]);
  const last = Math.max(0, states.length - 1);

  // Arrow keys step through the hand (not while typing a tag or note). A layout effect, so that a
  // key pressed as soon as the hand is on screen counts.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'))
        return;
      if (e.key === 'ArrowRight') setStep((s) => Math.min(last, s + 1));
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const names = useMemo(
    () =>
      hand && hand !== 'missing'
        ? Object.fromEntries(hand.seats.map((s) => [s.seat, s.name]))
        : null,
    [hand],
  );

  if (hand === null) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;
  if (hand === 'missing')
    return (
      <div className="p-8 text-center">
        <p className="text-ink">{t('replayer.notFound')}</p>
        <Link to="/history" className="mt-4 inline-block text-accent-strong underline">
          {t('replayer.back')}
        </Link>
      </div>
    );

  const isRoom = hand.mode === 'room';
  const raw = states[step]!;
  // A room hand keeps only my cards and shown cards; the others were stand-ins, so the result
  // comes from the record and nobody else's cards can be turned face up.
  const state =
    isRoom && raw.status === 'complete' && raw.result
      ? {
          ...raw,
          result: {
            ...raw.result,
            pots: hand.pots,
            returned: hand.returned,
            showdown: hand.showdown,
            netResult: hand.netResult,
            finalStacks: Object.fromEntries(
              hand.seats.map((s) => [s.seat, s.stack + (hand.netResult[s.seat] ?? 0)]),
            ),
          },
        }
      : raw;
  const view = replayView(state, hand.heroSeat, showAll && !isRoom);
  const net = heroNet(hand);
  const canPractise =
    !isRoom && step < last && state.status === 'betting' && state.toAct === hand.heroSeat;

  async function saveTags(tags: string[]) {
    if (hand === null || hand === 'missing') return;
    await db().hands.update(hand.id, { tags });
    setHand({ ...hand, tags });
  }
  async function addTag() {
    if (hand === null || hand === 'missing') return;
    const tag = tagInput.trim();
    setTagInput('');
    if (!tag || hand.tags.includes(tag)) return;
    await saveTags([...hand.tags, tag]);
  }
  async function saveNotes() {
    if (hand === null || hand === 'missing') return;
    await db().hands.update(hand.id, { notes });
    setHand({ ...hand, notes });
    setSaved(true);
  }
  async function playFromHere() {
    if (hand === null || hand === 'missing') return;
    const game = useGame.getState();
    // Pick up a game left in progress first, so its unfinished hand is not lost.
    if (game.status !== 'playing') await game.resume();
    const ok = await useGame.getState().playFromHere(hand, step);
    if (ok) void navigate('/play/table');
    else setPracticeError(true);
  }

  const btn =
    'min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line hover:bg-accent-soft disabled:opacity-40';

  return (
    <HeroSeatContext.Provider value={hand.heroSeat}>
      <SeatNamesContext.Provider value={names}>
        <div className="mx-auto max-w-7xl p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <Link to="/history" className="text-accent-strong underline">
              {t('replayer.back')}
            </Link>
            <h1 className="text-2xl font-bold text-ink">{t('replayer.title')}</h1>
            <span className="text-muted">{formatWhen(hand.startedAt)}</span>
            {hand.heroPosition && <span className="text-muted">{hand.heroPosition}</span>}
            <span
              className={`font-semibold ${net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-700' : 'text-ink'}`}
            >
              {formatResult(net, hand.bigBlind, lang)}
            </span>
            {hand.isReplay && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-strong">
                {t('history.practice')}
              </span>
            )}
            <Link
              to={`/drills/spot?hand=${hand.id}`}
              className="ml-auto inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-semibold text-white hover:bg-accent-deep"
            >
              {t('history.analyseLabel')}
            </Link>
          </div>

          <div className="mt-2 flex flex-col gap-4 lg:flex-row">
            <div className="min-w-0 flex-1">
              <TableView
                view={view}
                tableSize={hand.tableSize}
                botProfiles={Object.fromEntries(
                  hand.seats.flatMap((s) => (s.botProfileId ? [[s.seat, s.botProfileId]] : [])),
                )}
                thinking={false}
              />

              <div
                className="flex flex-wrap items-center justify-center gap-2"
                role="group"
                aria-label={t('replayer.controls')}
              >
                <button
                  type="button"
                  className={btn}
                  aria-label={t('replayer.start')}
                  disabled={step === 0}
                  onClick={() => setStep(0)}
                >
                  ⏮
                </button>
                <button
                  type="button"
                  className={btn}
                  disabled={step === 0}
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                >
                  ← {t('replayer.prev')}
                </button>
                <span className="min-w-24 text-center text-sm text-muted" data-testid="replay-step">
                  {t('replayer.step', { n: step, total: last })}
                </span>
                <button
                  type="button"
                  className={btn}
                  disabled={step === last}
                  onClick={() => setStep((s) => Math.min(last, s + 1))}
                >
                  {t('replayer.next')} →
                </button>
                <button
                  type="button"
                  className={btn}
                  aria-label={t('replayer.end')}
                  disabled={step === last}
                  onClick={() => setStep(last)}
                >
                  ⏭
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {STREETS.map(([street, cards]) => {
                  const at = streetStep(states, cards);
                  return (
                    <button
                      key={street}
                      type="button"
                      className={btn}
                      disabled={at < 0}
                      onClick={() => setStep(at)}
                    >
                      {t(`replayer.street.${street}`)}
                    </button>
                  );
                })}
                {!isRoom && (
                  <label className="ml-2 flex min-h-11 items-center gap-2 text-ink">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={showAll}
                      onChange={(e) => setShowAll(e.target.checked)}
                    />
                    {t('replayer.showAll')}
                  </label>
                )}
              </div>
              <div className="mt-4 text-center">
                {canPractise && (
                  <button
                    type="button"
                    className="min-h-11 rounded-2xl bg-accent px-6 py-3 font-semibold text-white"
                    onClick={() => void playFromHere()}
                  >
                    {t('replayer.playFromHere')}
                  </button>
                )}
                <p className="mt-1 text-sm text-muted">
                  {canPractise ? t('replayer.playFromHereHint') : t('replayer.playFromHereWhen')}
                </p>
                {practiceError && (
                  <p role="alert" className="mt-1 text-sm text-red-700">
                    {t('replayer.playFromHereBusy')}
                  </p>
                )}
              </div>
            </div>

            <aside className="flex w-full flex-col gap-4 lg:w-80">
              <HandLog hand={state} />
              <section className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
                <h2 className="text-sm font-semibold text-ink">{t('replayer.tags')}</h2>
                <ul className="mt-2 flex flex-wrap gap-2" data-testid="replay-tags">
                  {hand.tags.map((tag) => (
                    <li
                      key={tag}
                      className="flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-sm text-accent-strong"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={t('replayer.removeTag', { tag })}
                        className="px-1"
                        onClick={() => void saveTags(hand.tags.filter((x) => x !== tag))}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addTag();
                  }}
                >
                  <input
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line px-3"
                    aria-label={t('replayer.newTag')}
                    placeholder={t('replayer.newTag')}
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                  />
                  <button type="submit" className={btn}>
                    {t('replayer.addTag')}
                  </button>
                </form>
                <label className="mt-4 block text-sm font-semibold text-ink" htmlFor="replay-notes">
                  {t('replayer.notes')}
                </label>
                <textarea
                  id="replay-notes"
                  rows={4}
                  className="mt-1 w-full rounded-xl border border-line p-2"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setSaved(false);
                  }}
                />
                <div className="mt-2 flex items-center gap-3">
                  <button type="button" className={btn} onClick={() => void saveNotes()}>
                    {t('replayer.saveNotes')}
                  </button>
                  {saved && (
                    <span role="status" className="text-sm text-emerald-700">
                      {t('replayer.saved')}
                    </span>
                  )}
                </div>
              </section>
            </aside>
          </div>
        </div>
      </SeatNamesContext.Provider>
    </HeroSeatContext.Provider>
  );
}
