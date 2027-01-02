import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { playerView, type HandState } from '@pokermate/engine';
import { useRangePacks } from '../drills/packs';
import { PreflopLookup } from '../drills/PreflopLookup';
import { lookupForHand } from '../drills/preflopTable';
import { HERO_SEAT } from '../game/setup';
import { useActiveRoom } from '../rooms/useActiveRoom';
import { quiet } from '../settings/ui';

/**
 * Opens the preflop table over the bot table, on the player's seat, the raise they face and their
 * own hand. The hand waits behind it. Gone while the player is in a private room.
 */
export function PreflopTableButton({
  hand,
  className = '',
}: {
  hand: HandState;
  className?: string;
}) {
  const { t } = useTranslation();
  const room = useActiveRoom();
  const pack = useRangePacks((s) => s.active);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (room) return null;
  return (
    <>
      <button
        type="button"
        className={`${quiet} ${className}`}
        aria-haspopup="dialog"
        aria-label={t('preflopTable.button')}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true" className="font-bold text-accent-strong">
          ▦
        </span>
        <span className="ml-2 short:hidden">{t('preflopTable.title')}</span>
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            aria-labelledby="preflop-table-title"
            onClose={() => setOpen(false)}
            className="m-auto max-h-[92dvh] w-[min(56rem,96vw)] overflow-y-auto rounded-2xl bg-surface p-4 text-ink shadow-xl ring-1 ring-line backdrop:bg-black/50"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="preflop-table-title" className="text-xl font-bold">
                {t('preflopTable.title')}
              </h2>
              <button type="button" className={quiet} onClick={() => dialog.current?.close()}>
                {t('equity.close')}
              </button>
            </div>
            <PreflopLookup
              key={`${hand.seed}:${hand.actions.length}`}
              pack={pack}
              start={lookupForHand(pack, playerView(hand, HERO_SEAT))}
            />
          </dialog>,
          document.body,
        )}
    </>
  );
}
