import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { quiet } from '../settings/ui';

const EquityPanel = lazy(() =>
  import('../drills/EquityPanel').then((m) => ({ default: m.EquityPanel })),
);

/**
 * The calculator button at the top right of every screen; it opens over the screen, so a hand in
 * progress stays where it is. Left out of private rooms, where it would help one player against
 * the others, and of the calculator's own screen. The bot table puts the button in its side panel.
 */
export function EquityPopup() {
  const { pathname } = useLocation();
  if (
    pathname === '/equity' ||
    pathname === '/play/table' ||
    pathname === '/rooms' ||
    pathname.startsWith('/rooms/')
  )
    return null;
  return <CornerEquityButton />;
}

/** The button at the top right of the screen. */
export function CornerEquityButton() {
  return (
    <div className="flex justify-end px-4 pt-3 phone:px-2 phone:pt-2 short:absolute short:top-0 short:right-0 short:z-20">
      <EquityButton className="shadow-sm" />
    </div>
  );
}

/** Opens the calculator. The dialog sits at the end of the page, outside any dark panel. */
export function EquityButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // Loaded on first use, then kept, so the cards entered are still there next time.
  const [used, setUsed] = useState(false);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`${quiet} ${className}`}
        aria-haspopup="dialog"
        aria-label={t('equity.open')}
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <span aria-hidden="true" className="font-bold text-accent-strong">
          %
        </span>
        <span className="ml-2 short:hidden">{t('equity.title')}</span>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          aria-labelledby="equity-popup-title"
          onClose={() => setOpen(false)}
          className="m-auto max-h-[92dvh] w-[min(48rem,96vw)] overflow-y-auto rounded-2xl bg-surface p-4 text-ink shadow-xl ring-1 ring-line backdrop:bg-black/50"
        >
          {used && (
            <>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="equity-popup-title" className="text-xl font-bold">
                  {t('equity.title')}
                </h2>
                <button type="button" className={quiet} onClick={() => dialog.current?.close()}>
                  {t('equity.close')}
                </button>
              </div>
              <Suspense fallback={<p className="p-4 text-muted">{t('table.loading')}</p>}>
                <EquityPanel />
              </Suspense>
            </>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
