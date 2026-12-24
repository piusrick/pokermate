import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_REBUY, type RoomInfo, type RoomPlayerInfo } from '@pokermate/protocol';
import { primary, quiet, section } from '../settings/ui';
import { useFormatAmount } from '../table/format';

function Stepper({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2" role="group" aria-label={t('rooms.rebuy.count')}>
      <button
        type="button"
        className={quiet}
        aria-label={t('rooms.rebuy.fewer')}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output className="min-w-8 text-center text-lg font-semibold text-ink tabular-nums">
        {value}
      </output>
      <button
        type="button"
        className={quiet}
        aria-label={t('rooms.rebuy.more')}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

/**
 * How many starting stacks to buy. Out of chips: pick and ask (the server sets the limit from the
 * chip leader's stack). With automatic rebuys: pick the size of the next one at any time.
 */
export function RebuyPicker({
  room,
  mine,
  bigBlind,
  onRebuy,
}: {
  room: RoomInfo;
  mine: RoomPlayerInfo;
  bigBlind: number;
  onRebuy: (buyIns: number) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const [picked, setPicked] = useState(1);
  const { startingStack, rebuy } = room.settings;
  const busted = mine.stack <= 0;
  if (rebuy === 'off' || (!busted && rebuy !== 'auto')) return null;

  if (mine.rebuyRequested > 0)
    return (
      <p role="status" className="mt-4 font-semibold text-ink" data-testid="rebuy-asked">
        {t('rooms.rebuy.asked', { chips: fmt(mine.rebuyRequested * startingStack) })}
      </p>
    );

  // The chip leader may lose chips while the picker is open.
  const n = busted ? Math.min(picked, room.maxRebuy) : mine.autoRebuy;
  return (
    <section
      className={`${section} mt-4`}
      aria-labelledby="rebuy-title"
      data-testid={busted ? 'rebuy' : 'auto-rebuy'}
    >
      <h2 id="rebuy-title" className="mb-2 text-sm font-semibold text-ink">
        {t(busted ? 'rooms.rebuy.title' : 'rooms.rebuy.autoTitle')}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <Stepper
          value={n}
          max={busted ? room.maxRebuy : MAX_REBUY}
          onChange={busted ? setPicked : onRebuy}
        />
        {busted ? (
          <button type="button" className={primary} onClick={() => onRebuy(n)}>
            {t('rooms.rebuy.buy', { chips: fmt(n * startingStack) })}
          </button>
        ) : (
          <span className="text-sm text-ink">
            {t('rooms.rebuy.chips', { chips: fmt(n * startingStack) })}
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        {busted
          ? t('rooms.rebuy.limit', { chips: fmt(room.maxRebuy * startingStack) })
          : t('rooms.rebuy.autoHint')}
      </p>
    </section>
  );
}
