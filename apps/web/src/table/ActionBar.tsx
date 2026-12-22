import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView } from '@pokermate/engine';
import { clampTo, presets, sizedAction, sizingRange } from '../game/presets';
import { bb, bbToChips, useAmountDisplay, useFormatAmount } from './format';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

interface Props {
  view: PlayerView;
  legal: LegalActions;
  onAct: (action: Action) => void;
}

const big =
  'min-h-14 min-w-28 phone:min-w-0 phone:flex-1 phone:px-2 phone:text-base rounded-2xl px-5 text-lg font-semibold shadow-sm transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';

/** Fold, Check/Call and Bet/Raise, with sizing presets, a slider and an amount box. */
export function ActionBar({ view, legal, onAct }: Props) {
  const { t } = useTranslation();
  const range = sizingRange(legal);
  const options = presets(view, legal);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(() => (options[0] ? options[0].to : (range?.min ?? 0)));
  const [typed, setTyped] = useState<string | null>(null);
  const bigBlind = view.bigBlind;
  const fmt = useFormatAmount(bigBlind);
  const inChips = useAmountDisplay() === 'chips';
  // The amount box takes chips, or big blinds in big-blind mode.
  const toChips = (typedValue: string) =>
    inChips ? Math.round(Number(typedValue) || 0) : bbToChips(Number(typedValue) || 0, bigBlind);
  const boxValue = (chips: number) => (inChips ? String(chips) : bb(chips, bigBlind));

  const canFold = legal.toCall > 0;
  const shortCall = !legal.canCheck && !legal.call && legal.allIn !== null;
  const isBet = legal.bet !== null;

  const choose = (value: number) => {
    setTo(clampTo(legal, value));
    setTyped(null);
    setOpen(true);
  };

  const fold = () => canFold && onAct({ type: 'fold' });
  const checkOrCall = () => {
    if (legal.canCheck) onAct({ type: 'check' });
    else if (legal.call) onAct({ type: 'call', amount: legal.call.amount });
    else if (shortCall) onAct({ type: 'allIn', to: legal.allIn!.to });
  };
  const confirm = () => {
    if (!range) return;
    const amount = typed !== null ? clampTo(legal, toChips(typed)) : to;
    onAct(sizedAction(legal, amount));
  };
  const openOrConfirm = () => {
    if (!range) return;
    if (open) confirm();
    else setOpen(true);
  };

  const shortcuts: Record<string, () => void> = {
    f: fold,
    c: checkOrCall,
    r: () => range && setOpen(true),
    enter: () => open && confirm(),
    escape: () => setOpen(false),
  };
  options.forEach((p, i) => {
    shortcuts[String(i + 1)] = () => choose(p.to);
  });
  useKeyboardShortcuts(shortcuts);

  const shownTo = typed !== null ? clampTo(legal, toChips(typed)) : to;
  const confirmLabel =
    legal.allIn && shownTo >= legal.allIn.to
      ? t('table.allInTo', { amount: fmt(shownTo) })
      : isBet
        ? t('table.betTo', { amount: fmt(shownTo) })
        : t('table.raiseTo', { amount: fmt(shownTo) });

  return (
    <div
      className="relative flex flex-col items-end gap-3 phone:items-stretch phone:gap-2"
      data-testid="action-bar"
    >
      {open && range && (
        <div className="absolute right-0 bottom-full z-10 mb-3 w-[min(28rem,90vw)] rounded-2xl bg-panel p-4 shadow-lg ring-1 ring-line">
          <div role="group" aria-label={t('table.slider')} className="flex flex-wrap gap-2">
            {options.map((p, i) => (
              <button
                key={p.labelKey + i}
                type="button"
                onClick={() => choose(p.to)}
                aria-keyshortcuts={String(i + 1)}
                aria-pressed={typed === null && to === p.to}
                className="min-h-11 rounded-xl border border-line px-3 font-medium text-ink hover:bg-accent-soft aria-pressed:border-accent aria-pressed:bg-accent-soft"
              >
                <span className="mr-1 text-xs text-muted">{i + 1}</span>
                {t(p.labelKey, p.labelValues ?? {})}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <input
              type="range"
              aria-label={t('table.slider')}
              min={range.min}
              max={range.max}
              step={1}
              value={shownTo}
              onChange={(e) => choose(Number(e.target.value))}
              className="h-11 flex-1 accent-[var(--color-accent)]"
            />
            <input
              type="number"
              aria-label={t('table.amount')}
              min={Number(boxValue(range.min))}
              max={Number(boxValue(range.max))}
              step={inChips ? bigBlind / 2 : 0.5}
              value={typed ?? boxValue(to)}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={() => typed !== null && choose(toChips(typed))}
              className="h-11 w-24 rounded-xl border border-line px-2 text-right text-lg"
            />
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3 phone:gap-2">
        <button
          type="button"
          onClick={fold}
          disabled={!canFold}
          aria-keyshortcuts="F"
          className={`${big} bg-panel text-ink ring-1 ring-line hover:bg-accent-soft`}
        >
          {t('table.fold')}
        </button>
        <button
          type="button"
          onClick={checkOrCall}
          aria-keyshortcuts="C"
          className={`${big} bg-panel text-ink ring-1 ring-line hover:bg-accent-soft`}
        >
          {legal.canCheck
            ? t('table.check')
            : legal.call
              ? t('table.call', { amount: fmt(legal.call.amount) })
              : t('table.allInTo', { amount: fmt(legal.allIn?.to ?? 0) })}
        </button>
        <button
          type="button"
          onClick={openOrConfirm}
          disabled={!range}
          aria-keyshortcuts="R"
          className={`${big} bg-accent text-white hover:bg-accent-deep`}
        >
          {open ? confirmLabel : isBet ? t('table.bet') : t('table.raise')}
        </button>
      </div>
      {/* Keyboard keys mean nothing on a touch screen. */}
      <p className="text-xs text-muted pointer-coarse:hidden phone:hidden">
        {t('table.shortcuts')}
      </p>
    </div>
  );
}
