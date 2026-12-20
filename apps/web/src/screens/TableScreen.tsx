import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { legalActions, playerView } from '@pokermate/engine';
import { useGame } from '../game/store';
import { HERO_SEAT } from '../game/setup';
import { ActionBar } from '../table/ActionBar';
import { HandLog } from '../table/HandLog';
import { TableView } from '../table/TableView';
import { useKeyboardShortcuts } from '../table/useKeyboardShortcuts';
import { useFormatAmount } from '../table/format';

const quiet =
  'min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line hover:bg-white disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-accent';

export function TableScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const game = useGame();
  const [missing, setMissing] = useState(false);
  const fmt = useFormatAmount(game.hand?.bigBlind ?? 300);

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

  const view = playerView(hand, HERO_SEAT);
  const heroTurn = hand.status === 'betting' && hand.toAct === HERO_SEAT;
  const legal = heroTurn ? legalActions(hand) : null;
  const heroNet = hand.result?.netResult[HERO_SEAT];

  return (
    <div className="flex flex-col gap-4 p-4 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {handMeta.isReplay && (
          <p className="self-start rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">
            {t('table.replayBadge')}
          </p>
        )}
        <TableView
          view={view}
          tableSize={session.setup.tableSize}
          botProfiles={session.botProfiles}
          thinking={game.botThinking}
        />
        {game.error && (
          <p role="alert" className="text-red-700">
            {t('table.error', { message: game.error })}
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap gap-2">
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
          <div className="ml-auto">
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
                    className="min-h-14 rounded-2xl bg-accent px-6 text-lg font-semibold text-white hover:bg-accent-strong"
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
      <aside className="w-full lg:w-72">
        <HandLog hand={hand} />
      </aside>
    </div>
  );
}
