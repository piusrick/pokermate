import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Card } from '@pokermate/shared';
import { input, quiet } from '../settings/ui';
import { cardText } from '../table/format';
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
}

/**
 * A card text field with a tap-to-pick deck under it: choose a suit, then tap ranks. Built for
 * phones (every button is at least 44 px), and it fills the same text the field takes typed.
 */
export function CardField({ label, value, onChange, max, used = [], placeholder }: Props) {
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

  return (
    <div className="flex min-w-0 flex-col">
      <label htmlFor={id} className="font-semibold text-ink">
        {label}
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          className={`${input} min-w-0 flex-1 font-mono`}
        />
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
        </div>
      )}
    </div>
  );
}
