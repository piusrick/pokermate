import type { Position } from '@pokermate/shared';
import { toPokerStarsText } from '@pokermate/engine';
import { SCHEMA_VERSION } from '../db/database';
import type { StoredHand } from '../game/summary';

export type ResultFilter = 'all' | 'won' | 'lost';

export interface HistoryFilters {
  /** Local dates as YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
  position: Position | '';
  result: ResultFilter;
  tag: string;
  /** Smallest pot to show, in big blinds (0 = any). */
  minPotBb: number;
  flaggedOnly: boolean;
  includePractice: boolean;
  /** Matches tags and notes, ignoring case. */
  search: string;
}

export const NO_FILTERS: HistoryFilters = {
  from: '',
  to: '',
  position: '',
  result: 'all',
  tag: '',
  minPotBb: 0,
  flaggedOnly: false,
  includePractice: true,
  search: '',
};

export const potOf = (h: StoredHand) => h.pots.reduce((a, p) => a + p.amount, 0);
export const heroNet = (h: StoredHand) => h.netResult[h.heroSeat] ?? 0;

/** The local calendar date of an ISO time, as YYYY-MM-DD. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** DD/MM/YYYY HH:mm in local time. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function filterHands(hands: readonly StoredHand[], f: HistoryFilters): StoredHand[] {
  const search = f.search.trim().toLowerCase();
  return hands.filter((h) => {
    const day = localDay(h.startedAt);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.position && h.heroPosition !== f.position) return false;
    const net = heroNet(h);
    if (f.result === 'won' && net <= 0) return false;
    if (f.result === 'lost' && net >= 0) return false;
    if (f.tag && !h.tags.includes(f.tag)) return false;
    if (f.minPotBb > 0 && potOf(h) < f.minPotBb * h.bigBlind) return false;
    if (f.flaggedOnly && !h.flagged) return false;
    if (!f.includePractice && h.isReplay) return false;
    if (search) {
      const text = `${h.tags.join(' ')} ${h.notes}`.toLowerCase();
      if (!text.includes(search)) return false;
    }
    return true;
  });
}

export function allTags(hands: readonly StoredHand[]): string[] {
  return [...new Set(hands.flatMap((h) => h.tags))].sort();
}

/** The app's own JSON export: the hands exactly as stored. */
export function exportJson(hands: readonly StoredHand[]): string {
  return JSON.stringify({ app: 'PokerMate', schemaVersion: SCHEMA_VERSION, hands }, null, 2);
}

/** PokerStars-style text for review tools; the player is called "Hero". */
export function exportText(hands: readonly StoredHand[]): string {
  return hands
    .map((h) => {
      const names = new Map(h.seats.map((s) => [s.seat, s.name]));
      return toPokerStarsText(h, {
        nameOf: (seat) => (seat === h.heroSeat ? 'Hero' : (names.get(seat) ?? `Seat ${seat + 1}`)),
      });
    })
    .join('\n\n');
}

/** Save text as a file through the browser. */
export function download(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A result in chips with big blinds alongside: "+12,300 (+41bb)". */
export function formatResult(chips: number, bigBlind: number, lang: string): string {
  const sign = chips > 0 ? '+' : chips < 0 ? '-' : '';
  const n = new Intl.NumberFormat(lang).format(Math.abs(chips));
  const bbs = Math.round((Math.abs(chips) / bigBlind) * 10) / 10;
  return `${sign}${n} (${sign}${bbs}bb)`;
}
