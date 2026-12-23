import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Card } from '@pokermate/shared';
import { input, quiet } from '../settings/ui';
import { cardText } from '../table/format';
import { Card as PlayingCard } from '../table/Card';
import { readCards } from './equityCalc';

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'] as const;
const SUITS = ['s', 'h', 'd', 'c'] as const;
const RED = new Set(['h', 'd']);

interface Props {
  label: string;
  /** The field text, e.g. "Ah Qd"; typing still works. */
  value: string;
  onChange: (text: string) => void;
  /** Most cards the field takes (2 for a hand, 5 for a board). */
  max: number;
  /** Cards already used in other fields; they cannot be picked here. */
  used?: readonly Card[];
  placeholder?: string;
  /**
   * Show the cards as pictures in these groups of slots (a hand is one group of 2; a board is
   * flop 3, turn 1, river 1). The text box then moves into the picker.
   */
  slots?: readonly CardSlots[];
}

export interface CardSlots {
  key: string;
  count: number;
  /** Written on the box, e.g. "Flop"; groups with a caption get their own box. */
  caption?: string;
  /** Second line under the group, e.g. "Not dealt yet". */
  note?: string | undefined;
  /** Fade cards that do not count yet. */
  dim?: boolean;
  /** Outline the group the hand has reached. */
  current?: boolean;
}

/**
 * A card text field with a tap-to-pick deck under it: choose a suit, then tap ranks. Built for
 * phones (every button is at least 44 px), and it fills the same text the field takes typed.
 */
export function CardField({ label, value, onChange, max, used = [], placeholder, slots }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [suit, setSuit] = useState<(typeof SUITS)[number]>('s');
  const chosen = readCards(value) ?? [];
  const taken = new Set(used);
  const pickLabel = t('cards.pickFor', { field: label });

  const toggle = (card: Card) => {
    const next = chosen.includes(card) ? chosen.filter((c) => c !== card) : [...chosen, card];
    onChange(next.join(' '));
  };

  const textBox = (
    <input
      id={id}
      aria-label={slots ? label : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="off"
      className={`${input} min-w-0 flex-1 font-mono`}
    />
  );

  return (
    <div className="flex min-w-0 flex-col">
      {slots ? (
        <span className="font-semibold text-ink">{label}</span>
      ) : (
        <label htmlFor={id} className="font-semibold text-ink">
          {label}
        </label>
      )}
      <div className={`mt-1 flex gap-2 ${slots ? 'flex-wrap items-start' : ''}`}>
        {slots ? <CardSlotsView label={label} cards={chosen} slots={slots} /> : textBox}
        <button
          type="button"
          className={quiet}
          aria-expanded={open}
          aria-label={pickLabel}
          onClick={() => setOpen(!open)}
        >
          {open ? t('cards.done') : t('cards.pick')}
        </button>
      </div>
      {!slots && chosen.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1" data-testid="card-pictures">
          {chosen.map((c, i) => (
            <PlayingCard key={i} card={c} size="sm" />
          ))}
        </div>
      )}
      {open && (
        <div
          role="group"
          aria-label={pickLabel}
          className="mt-2 rounded-xl bg-panel p-2 ring-1 ring-line"
        >
          <div role="radiogroup" aria-label={t('cards.suit')} className="grid grid-cols-4 gap-1">
            {SUITS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={suit === s}
                aria-label={t(`cards.suits.${s}`)}
                onClick={() => setSuit(s)}
                className={`min-h-11 rounded-lg text-2xl ring-1 ring-line aria-checked:bg-accent-soft aria-checked:ring-2 aria-checked:ring-accent ${RED.has(s) ? 'text-red-700' : 'text-ink'}`}
              >
                {cardText(`A${s}` as Card).slice(1)}
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1 sm:grid-cols-13">
            {RANKS.map((r) => {
              const card = `${r}${suit}` as Card;
              const on = chosen.includes(card);
              const off = !on && (taken.has(card) || chosen.length >= max);
              return (
                <button
                  key={card}
                  type="button"
                  aria-pressed={on}
                  aria-label={cardText(card)}
                  disabled={off}
                  onClick={() => toggle(card)}
                  className={`min-h-11 rounded-lg bg-white font-bold ring-1 ring-slate-300 disabled:opacity-30 aria-pressed:ring-3 aria-pressed:ring-accent ${RED.has(suit) ? 'text-red-700' : 'text-slate-900'}`}
                >
                  {r === 'T' ? '10' : r}
                </button>
              );
            })}
          </div>
          {slots && (
            <div className="mt-3 flex flex-col gap-1">
              <p className="text-sm text-muted">{t('cards.typeHint')}</p>
              {textBox}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The chosen cards as pictures, with a dashed outline for each card still to come. */
function CardSlotsView({
  label,
  cards,
  slots,
}: {
  label: string;
  cards: readonly Card[];
  slots: readonly CardSlots[];
}) {
  const { t } = useTranslation();
  const starts = slots.map((_, i) => slots.slice(0, i).reduce((n, s) => n + s.count, 0));
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2 phone:gap-1">
      {slots.map((s, g) => (
        <div
          key={s.key}
          data-testid={`slots-${s.key}`}
          className={`flex flex-col items-center rounded-xl ${s.caption ? 'px-2.5 py-2 phone:px-1' : ''} ${s.current ? 'bg-accent-soft ring-2 ring-accent' : s.caption ? 'ring-1 ring-line' : ''}`}
        >
          {s.caption && <span className="mb-1 text-sm font-semibold text-ink">{s.caption}</span>}
          <div className="flex gap-1">
            {Array.from({ length: s.count }, (_, i) => {
              const card = cards[starts[g]! + i];
              return card ? (
                <PlayingCard key={i} card={card} dim={s.dim ?? false} />
              ) : (
                <div
                  key={i}
                  role="img"
                  aria-label={t('cards.empty')}
                  className="h-14 w-10 rounded-lg border-2 border-dashed border-line sm:h-16 sm:w-12"
                />
              );
            })}
          </div>
          {s.note && <span className="text-xs text-muted">{s.note}</span>}
        </div>
      ))}
    </div>
  );
}
