import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  CHART_ACTIONS,
  freqsFor,
  playedCombos,
  type HandClass,
  type RangePack,
} from '@pokermate/trainer';
import { chip } from '../settings/ui';
import { chooseChart, type HandLookup, type Lookup } from './preflopTable';
import { RangeGrid } from './RangeGrid';

function Choice<T extends string>({
  legend,
  options,
  value,
  label,
  onChange,
}: {
  legend: string;
  options: readonly T[];
  value: T | null;
  label: (x: T) => string;
  onChange: (x: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={x === value}
            className={`${chip(x === value)} phone:px-3 phone:text-sm`}
            onClick={() => onChange(x)}
          >
            {label(x)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Look up a preflop chart by situation, seat and raiser, and a hand in it. `start` opens it on a
 * hand in progress. Read only; the charts are changed in the range editor.
 */
export function PreflopLookup({ pack, start }: { pack: RangePack; start?: HandLookup | null }) {
  const { t } = useTranslation();
  const [want, setWant] = useState<Lookup>(
    start?.lookup ?? { situation: 'open', seat: 'BTN', opener: null },
  );
  const [hand, setHand] = useState<HandClass | null>(start?.hand ?? null);
  // The notes about the hand in progress go once the reader looks somewhere else.
  const [moved, setMoved] = useState(false);
  const choice = chooseChart(pack, want);
  if (!choice) return <p className="text-muted">{t('preflopTable.empty')}</p>;

  const { chart, lookup } = choice;
  const uncovered = !moved && start?.noTable === true;
  const look = (patch: Partial<Lookup>) => {
    setWant({ ...lookup, ...patch });
    setMoved(true);
  };
  const seatName = (p: string) => t(`positions.${p}`);
  const played = playedCombos(chart);
  const freqs = hand ? freqsFor(chart, hand) : null;
  const plays = freqs
    ? CHART_ACTIONS.filter((a) => (freqs[a] ?? 0) > 0)
        .sort((a, b) => freqs[b]! - freqs[a]!)
        .map((a) =>
          t('preflopTable.plays', {
            action: t(`drills.answer.${lookup.situation}.${a}`),
            pct: Math.round(freqs[a]! * 100),
          }),
        )
        .join(' · ')
    : null;

  return (
    // Opened on a hand, a phone shows the answer first and the choices under it.
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="space-y-4">
        <Choice
          legend={t('preflopTable.situation')}
          options={choice.situations}
          value={lookup.situation}
          label={(s) => t(`preflopTable.situations.${s}`)}
          onChange={(situation) => look({ situation })}
        />
        <Choice
          legend={t('preflopTable.seat')}
          options={choice.seats}
          value={lookup.seat}
          label={seatName}
          onChange={(seat) => look({ seat })}
        />
        {lookup.situation === 'vsOpen' && (
          <Choice
            legend={t('preflopTable.opener')}
            options={choice.openers}
            value={lookup.opener}
            label={seatName}
            onChange={(opener) => look({ opener })}
          />
        )}
      </div>
      <div className={`min-w-0 space-y-2 ${start ? 'max-md:order-first' : ''}`}>
        {start && !moved && !uncovered && start.realSeat && (
          <p className="text-sm font-medium text-ink">
            {t('preflopTable.nearest', {
              real: seatName(start.realSeat),
              near: seatName(lookup.seat),
            })}
          </p>
        )}
        {/* An answer from another situation's table would mislead, so there is none. */}
        {uncovered ? (
          <p role="status" className="font-medium text-ink" data-testid="no-table">
            {t('preflopTable.noTable')}
          </p>
        ) : (
          <p role="status" className="text-lg font-semibold text-ink" data-testid="lookup-answer">
            {hand ? `${hand}: ${plays}` : t('preflopTable.pick')}
          </p>
        )}
        <p className="text-sm text-muted" data-testid="lookup-count">
          {t('ranges.played', { combos: played.combos, pct: played.percent })}
        </p>
        <RangeGrid
          chart={chart}
          highlight={hand ?? undefined}
          onPick={(h) => {
            setHand(h);
            setMoved(true);
          }}
        />
        <p className="text-xs text-muted">{t('preflopTable.help')}</p>
        <p className="text-xs text-muted">
          {t('preflopTable.pack', { name: pack.name })}{' '}
          {!start && (
            <Link to="/drills/ranges" className="font-medium text-accent-strong underline">
              {t('preflopTable.edit')}
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}
