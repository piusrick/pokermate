import { playerView, type HandState, type PlayerView } from '@pokermate/engine';

export const STREETS = [
  ['preflop', 0],
  ['flop', 3],
  ['turn', 4],
  ['river', 5],
] as const;

/** The first step at which `cards` board cards are out (0 for preflop), or -1 if never. */
export function streetStep(states: readonly HandState[], cards: number): number {
  if (cards === 0) return 0;
  return states.findIndex((s) => s.board.length >= cards);
}

/** The hero's view of a replay step; with `showAll`, every player's cards face up. */
export function replayView(state: HandState, heroSeat: number, showAll: boolean): PlayerView {
  const view = playerView(state, heroSeat);
  if (!showAll) return view;
  return {
    ...view,
    players: view.players.map((p) => {
      const hole = state.players.find((x) => x.seat === p.seat)?.hole;
      return hole ? { ...p, holeCards: [hole[0], hole[1]] } : p;
    }),
  };
}
