import type { Card, HandHistory, PotResult, Street } from '@pokermate/shared';
import { describeHand } from './evaluator';

export interface TextExportOptions {
  /** How to show seat names; defaults to the names stored in the hand. */
  nameOf?: (seat: number) => string;
  tableName?: string;
}

const CATEGORY_TEXT: Record<string, string> = {
  highCard: 'high card',
  onePair: 'a pair',
  twoPair: 'two pair',
  threeOfAKind: 'three of a kind',
  straight: 'a straight',
  flush: 'a flush',
  fullHouse: 'a full house',
  fourOfAKind: 'four of a kind',
  straightFlush: 'a straight flush',
};

const ORDINAL = ['FIRST', 'SECOND', 'THIRD'];

const cards = (c: readonly Card[]) => `[${c.join(' ')}]`;

function stamp(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
}

/**
 * A PokerStars-style text version of a hand, so it can be opened in other review tools.
 * Seats are numbered from 1. Play-money chips only.
 */
export function toPokerStarsText(h: HandHistory, options: TextExportOptions = {}): string {
  const byName = new Map(h.seats.map((s) => [s.seat, s.name]));
  const name = options.nameOf ?? ((seat: number) => byName.get(seat) ?? `Seat ${seat + 1}`);
  const hero = h.seats.find((s) => s.isHero);
  const lines: string[] = [];
  lines.push(
    `PokerMate Hand #${h.id}: Hold'em No Limit (${h.smallBlind}/${h.bigBlind}) - ${stamp(h.startedAt)}`,
  );
  lines.push(
    `Table '${options.tableName ?? 'PokerMate'}' ${h.tableSize}-max Seat #${h.buttonSeat + 1} is the button`,
  );
  for (const s of [...h.seats].sort((a, b) => a.seat - b.seat)) {
    lines.push(`Seat ${s.seat + 1}: ${name(s.seat)} (${s.stack} in chips)`);
  }

  // Chips each seat has in front of it on the current street, and the street's highest bet.
  let committed = new Map<number, number>();
  let level = 0;
  const stacks = new Map(h.seats.map((s) => [s.seat, s.stack]));
  for (const p of h.posts) {
    const label =
      p.kind === 'smallBlind'
        ? 'posts small blind'
        : p.kind === 'bigBlind'
          ? 'posts big blind'
          : 'posts big blind';
    lines.push(`${name(p.seat)}: ${label} ${p.amount}`);
    committed.set(p.seat, (committed.get(p.seat) ?? 0) + p.amount);
    stacks.set(p.seat, stacks.get(p.seat)! - p.amount);
    level = Math.max(level, committed.get(p.seat)!);
  }
  lines.push('*** HOLE CARDS ***');
  if (hero && h.holeCards[hero.seat])
    lines.push(`Dealt to ${name(hero.seat)} ${cards(h.holeCards[hero.seat]!)}`);

  const boardAt: Record<Exclude<Street, 'preflop' | 'showdown'>, number> = {
    flop: 3,
    turn: 4,
    river: 5,
  };
  const header = (street: 'flop' | 'turn' | 'river', board = h.board, run = '') => {
    const shown = board.slice(0, boardAt[street]);
    if (street === 'flop') return `*** ${run}FLOP *** ${cards(shown)}`;
    return `*** ${run}${street.toUpperCase()} *** ${cards(shown.slice(0, -1))} [${shown.at(-1)}]`;
  };
  let street: Street = 'preflop';
  const nextStreet = (s: 'flop' | 'turn' | 'river') => {
    street = s;
    committed = new Map();
    level = 0;
    lines.push(header(s));
  };

  for (const a of h.actions) {
    const order: Street[] = ['preflop', 'flop', 'turn', 'river'];
    while (order.indexOf(a.street) > order.indexOf(street)) {
      nextStreet(order[order.indexOf(street) + 1] as 'flop' | 'turn' | 'river');
    }
    const who = name(a.seat);
    const before = committed.get(a.seat) ?? 0;
    const act = a.action;
    let text: string;
    if (act.type === 'fold') text = 'folds';
    else if (act.type === 'check') text = 'checks';
    else if (act.type === 'call') text = `calls ${act.amount}`;
    else if (act.type === 'bet') text = `bets ${act.amount}`;
    else if (act.type === 'raise') text = `raises ${act.to - level} to ${act.to}`;
    else {
      // All-in: a bet, a raise or a call, depending on the amount.
      if (act.to <= level) text = `calls ${act.to - before}`;
      else if (level === 0) text = `bets ${act.to}`;
      else text = `raises ${act.to - level} to ${act.to}`;
      text += ' and is all-in';
    }
    const total =
      act.type === 'call'
        ? before + act.amount
        : act.type === 'bet'
          ? act.amount
          : 'to' in act
            ? act.to
            : before;
    if (total > before) {
      stacks.set(a.seat, stacks.get(a.seat)! - (total - before));
      committed.set(a.seat, total);
      level = Math.max(level, total);
    }
    lines.push(`${who}: ${text}`);
  }
  // Board cards dealt after the betting finished (all-in run-outs).
  if (!h.boards)
    for (const s of ['flop', 'turn', 'river'] as const) {
      const order = ['preflop', 'flop', 'turn', 'river'];
      if (h.board.length >= boardAt[s] && order.indexOf(s) > order.indexOf(street)) nextStreet(s);
    }

  if (h.returned)
    lines.push(`Uncalled bet (${h.returned.amount}) returned to ${name(h.returned.seat)}`);
  const showDown = (board: readonly Card[]) => {
    if (!h.showdown) return;
    for (const seat of h.showdown.order) {
      const hole = h.holeCards[seat];
      if (h.showdown.shown.includes(seat) && hole) {
        const desc = describeHand([...hole, ...board]);
        lines.push(`${name(seat)}: shows ${cards(hole)} (${CATEGORY_TEXT[desc.category]})`);
      } else {
        lines.push(`${name(seat)}: mucks hand`);
      }
    }
  };

  // Pay each pot; odd chips go to the first winner left of the button.
  const fromButton = (s: number) => (s - h.buttonSeat - 1 + h.tableSize) % h.tableSize;
  const won = new Map<number, number>();
  const pay = (pot: PotResult, i: number, pots: PotResult[]) => {
    const winners = [...pot.winners].sort((a, b) => fromButton(a) - fromButton(b));
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    const potName = pots.length === 1 ? 'pot' : i === 0 ? 'main pot' : `side pot-${i}`;
    for (const w of winners) {
      const amount = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      won.set(w, (won.get(w) ?? 0) + amount);
      lines.push(`${name(w)} collected ${amount} from ${potName}`);
    }
  };
  if (h.boards) {
    const from = ({ preflop: 0, flop: 3, turn: 4 } as Record<string, number>)[street] ?? 0;
    h.boards.forEach((board, run) => {
      for (const s of ['flop', 'turn', 'river'] as const)
        if (boardAt[s] > from) lines.push(header(s, board, `${ORDINAL[run]} `));
    });
    h.boards.forEach((board, run) => {
      lines.push(`*** ${ORDINAL[run]} SHOW DOWN ***`);
      showDown(board);
      h.pots.filter((p) => p.run === run).forEach(pay);
    });
  } else {
    if (h.showdown) {
      lines.push('*** SHOW DOWN ***');
      showDown(h.board);
    }
    h.pots.forEach(pay);
  }

  const total = h.pots.reduce((a, p) => a + p.amount, 0);
  lines.push('*** SUMMARY ***');
  lines.push(`Total pot ${total} | Rake 0`);
  if (h.boards) {
    lines.push(`Hand was run ${h.boards.length === 2 ? 'twice' : 'three times'}`);
    h.boards.forEach((b, run) => lines.push(`${ORDINAL[run]} Board ${cards(b)}`));
  } else if (h.board.length > 0) lines.push(`Board ${cards(h.board)}`);
  const foldedOn = new Map<number, Street>();
  for (const a of h.actions) if (a.action.type === 'fold') foldedOn.set(a.seat, a.street);
  const streetName: Record<string, string> = {
    preflop: 'before Flop',
    flop: 'on the Flop',
    turn: 'on the Turn',
    river: 'on the River',
  };
  for (const s of [...h.seats].sort((a, b) => a.seat - b.seat)) {
    const role = s.seat === h.buttonSeat ? ' (button)' : '';
    const f = foldedOn.get(s.seat);
    const w = won.get(s.seat);
    const hole = h.holeCards[s.seat];
    let tail: string;
    if (f) tail = `folded ${streetName[f]}`;
    else if (h.showdown?.shown.includes(s.seat) && hole)
      tail = w ? `showed ${cards(hole)} and won (${w})` : `showed ${cards(hole)} and lost`;
    else if (w) tail = `collected (${w})`;
    else tail = 'mucked';
    lines.push(`Seat ${s.seat + 1}: ${name(s.seat)}${role} ${tail}`);
  }
  return lines.join('\n') + '\n';
}
