import type { ActionRecord, Card, Chips, PostRecord, Street } from '@pokermate/shared';
import { legalActions } from './hand';
import type { HandResult, HandState, LegalActions } from './types';

export interface PlayerViewSeat {
  seat: number;
  name: string;
  stack: Chips;
  committed: Chips;
  total: Chips;
  folded: boolean;
  allIn: boolean;
  /** Own cards always; other players' cards only once shown at showdown. */
  holeCards: [Card, Card] | null;
}

/** What one seat may see. Never contains the deck or another player's unshown cards. */
export interface PlayerView {
  seat: number;
  status: HandState['status'];
  street: Street;
  board: Card[];
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  smallBlind: Chips;
  bigBlind: Chips;
  pot: Chips;
  currentBet: Chips;
  toAct: number | null;
  players: PlayerViewSeat[];
  posts: PostRecord[];
  actions: ActionRecord[];
  legal: LegalActions | null;
  result: HandResult | null;
}

export function playerView(state: HandState, seat: number): PlayerView {
  const shown = new Set(state.result?.showdown?.shown ?? []);
  const names = new Map(state.config.seats.map((s) => [s.seat, s.name]));
  return {
    seat,
    status: state.status,
    street: state.street,
    board: [...state.board],
    buttonSeat: state.buttonSeat,
    sbSeat: state.sbSeat,
    bbSeat: state.bbSeat,
    smallBlind: state.smallBlind,
    bigBlind: state.bigBlind,
    pot: state.players.reduce((a, p) => a + p.total, 0),
    currentBet: state.currentBet,
    toAct: state.toAct,
    players: state.players.map((p) => ({
      seat: p.seat,
      name: names.get(p.seat) ?? '',
      stack: p.stack,
      committed: p.committed,
      total: p.total,
      folded: p.folded,
      allIn: p.allIn,
      holeCards: p.seat === seat || shown.has(p.seat) ? [p.hole[0], p.hole[1]] : null,
    })),
    posts: state.posts.map((p) => ({ ...p })),
    actions: state.actions.map((a) => ({ ...a })),
    legal: state.toAct === seat ? legalActions(state) : null,
    result: state.result,
  };
}
