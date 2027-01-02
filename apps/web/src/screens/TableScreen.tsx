import { useEffect, useState } from 'react';
import { CoachPanel } from '../coach/CoachPanel';
import { useCoachSettings } from '../coach/settings';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { legalActions, playerView, type HandState } from '@pokermate/engine';
import type { HandMeta, SessionRecord } from '../db/database';
import { SessionPanel } from '../table/SessionPanel';
import { useGame } from '../game/store';
import { HERO_SEAT } from '../game/setup';
import { ActionBar } from '../table/ActionBar';
import { HandLog } from '../table/HandLog';
import { useBotRemark, useDealerLine } from '../table/chatter';
import { useHandLines } from '../table/handLines';
import { TableView } from '../table/TableView';
import { EquityButton } from '../app/EquityPopup';
import { useCompact } from '../table/useCompact';
import { PreflopTableButton } from '../table/PreflopTableButton';
import { PanelTabs } from '../table/PanelTabs';
import { useKeyboardShortcuts } from '../table/useKeyboardShortcuts';
import { useRangePacks } from '../drills/packs';
import { useFormatAmount } from '../table/format';
import { useTableSounds } from '../settings/sounds';

const quiet =
  'min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line hover:bg-panel disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-accent';

export function TableScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const game = useGame();
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!useCoachSettings.getState().loaded) void useCoachSettings.getState().load();
    if (!useRangePacks.getState().loaded) void useRangePacks.getState().load();
  }, []);

  useEffect(() => {
    if (useGame.getState().status === 'idle') {
      void useGame
        .getState()
        .resume()
        .then((ok) => setMissing(!ok));
    }
  }, []);

  useEffect(() => {
    if (game.status === 'ended' && game.session) {
      void navigate(`/play/summary/${game.session.id}`);
    }
  }, [game.status, game.session, navigate]);

  const { hand, session, handMeta } = game;
  const complete = hand?.status === 'complete';
  useKeyboardShortcuts({ enter: () => void useGame.getState().nextHand() }, complete);

  if (missing) {
    return (
      <div className="p-8 text-center">
        <p className="text-lg text-ink">{t('table.noGame')}</p>
        <Link
          to="/play"
          className="mt-4 inline-block rounded-xl bg-accent px-5 py-3 font-semibold text-white"
        >
          {t('table.startOne')}
        </Link>
      </div>
    );
  }
  if (!hand || !session || !handMeta) {
    return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;
  }

  return <PlayingTable hand={hand} session={session} handMeta={handMeta} />;
}

function PlayingTable({
  hand,
  session,
  handMeta,
}: {
  hand: HandState;
  session: SessionRecord;
  handMeta: HandMeta;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const game = useGame();
  const fmt = useFormatAmount(hand.bigBlind);
  const complete = hand.status === 'complete';
  const compact = useCompact();
  const lines = useHandLines(hand);
  const dealerLine = useDealerLine(hand, lines[lines.length - 1]);
  const remark = useBotRemark(hand);
  useTableSounds(hand, HERO_SEAT);

  const view = playerView(hand, HERO_SEAT);
  const heroTurn = hand.status === 'betting' && hand.toAct === HERO_SEAT;
  const legal = heroTurn ? legalActions(hand) : null;
  const heroNet = hand.result?.netResult[HERO_SEAT];
  // Hint on request: remember which decision the hero asked about (button or H).
  const decision = `${hand.seed}:${hand.actions.length}`;
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  useKeyboardShortcuts({ h: () => setRevealedFor(decision) }, heroTurn);

  return (
    <>
      {compact && (
        <div className="flex justify-end gap-2 px-2 pt-2 short:absolute short:top-0 short:right-0 short:z-20">
          <PreflopTableButton hand={hand} className="shadow-sm" />
          <EquityButton className="shadow-sm" />
        </div>
      )}
      <div className="flex flex-col gap-4 p-4 xl:flex-row phone:gap-3 phone:p-2 phone:pb-32 short:pb-2">
        <div className="flex min-w-0 flex-1 flex-col gap-4 phone:gap-2 short:flex-row short:items-start">
          {handMeta.isReplay && (
            <p className="self-start rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">
              {t('table.replayBadge')}
            </p>
          )}
          <TableView
            key={handMeta.id ?? hand.seed}
            view={view}
            tableSize={session.setup.tableSize}
            botProfiles={session.botProfiles}
            thinking={game.botThinking}
            remark={session.setup.chatter === false ? null : remark}
            dealer={session.setup.chatter === false ? null : { line: dealerLine }}
            live
          />
          {game.error && (
            <p role="alert" className="text-red-700">
              {t('table.error', { message: game.error })}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between short:w-60 short:shrink-0 short:pt-11 short:flex-col-reverse short:items-stretch">
            <div className="flex flex-wrap gap-2 phone:text-sm">
              <button
                type="button"
                className={quiet}
                aria-pressed={handMeta.flagged}
                onClick={() => void game.toggleFlag()}
              >
                {handMeta.flagged ? `⚑ ${t('table.flagged')}` : t('table.flag')}
              </button>
              <button
                type="button"
                className={quiet}
                disabled={heroTurn || complete || game.fastForward}
                onClick={() => game.setFastForward(true)}
              >
                {t('table.fastForward')}
              </button>
              <button
                type="button"
                className={quiet}
                onClick={() => {
                  void game.endSession().then((id) => id && navigate(`/play/summary/${id}`));
                }}
              >
                {t('table.end')}
              </button>
            </div>
            {/* Phones held upright: the action buttons stay fixed above the menu bar, under the thumb. */}
            <div
              className="ml-auto sm:shrink-0 phone:fixed phone:inset-x-0 phone:bottom-[calc(3.6rem+env(safe-area-inset-bottom))] phone:z-20 phone:ml-0 phone:bg-panel/95 phone:p-2 phone:shadow-[0_-4px_12px_rgb(0_0_0/0.08)] phone:backdrop-blur short:static short:bg-transparent short:p-0 short:shadow-none"
              data-testid="action-area"
            >
              {legal && (
                <ActionBar
                  key={hand.actions.length}
                  view={view}
                  legal={legal}
                  onAct={(a) => void game.act(a)}
                />
              )}
              {complete && (
                <div className="flex flex-col items-end gap-2">
                  {heroNet !== undefined && (
                    <p className="text-lg font-semibold text-ink" data-testid="hand-result">
                      {t('table.yourResult', {
                        amount: (heroNet > 0 ? '+' : '') + fmt(heroNet),
                      })}
                    </p>
                  )}
                  <div className="flex gap-3">
                    <button
                      type="button"
                      className={quiet}
                      disabled={!game.lastHandId}
                      onClick={() => void game.replayDeal()}
                    >
                      {t('table.replay')}
                    </button>
                    <button
                      type="button"
                      autoFocus
                      aria-keyshortcuts="Enter"
                      className="min-h-14 rounded-2xl bg-accent px-6 text-lg font-semibold text-white hover:bg-accent-deep"
                      onClick={() => void game.nextHand()}
                    >
                      {t('table.nextHand')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <PanelTabs
          top={
            <>
              <EquityButton className="w-full" />
              <PreflopTableButton hand={hand} className="w-full" />
            </>
          }
          className="xl:w-80"
          panels={[
            {
              id: 'coach',
              labelKey: 'table.tabs.coach',
              node: (
                <CoachPanel
                  key="coach"
                  hand={hand}
                  handMeta={handMeta}
                  botProfiles={session.botProfiles}
                  revealed={revealedFor === decision}
                  onReveal={() => setRevealedFor(decision)}
                />
              ),
            },
            {
              id: 'session',
              labelKey: 'table.tabs.session',
              node: <SessionPanel key="session" bigBlind={hand.bigBlind} />,
            },
            { id: 'log', labelKey: 'table.tabs.log', node: <HandLog key="log" hand={hand} /> },
          ]}
        />
      </div>
    </>
  );
}
