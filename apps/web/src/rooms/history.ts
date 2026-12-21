import type { HandHistory } from '@pokermate/shared';
import { positionOf } from '@pokermate/stats';
import { db } from '../db/database';
import type { StoredHand } from '../game/summary';

/**
 * Keep my copy of a room hand in History, marked "Room". It holds only my cards and cards shown
 * at showdown. Room hands are left out of training stats and the leak finder.
 */
export function roomStoredHand(history: HandHistory, playerId: string): StoredHand | null {
  const seat = history.seats.find((s) => s.playerId === playerId)?.seat;
  if (seat === undefined) return null;
  return {
    ...history,
    mode: 'room',
    flagged: false,
    flaggedKey: 0,
    tags: ['room'],
    notes: '',
    heroSeat: seat,
    isReplay: false,
    heroPosition: positionOf(history, seat),
  };
}

export async function saveRoomHand(history: HandHistory, playerId: string): Promise<void> {
  const stored = roomStoredHand(history, playerId);
  if (!stored) return;
  try {
    // A hand already kept (for example after asking for the room's history again) keeps its notes.
    if (await db().hands.get(stored.id)) return;
    await db().hands.put(stored);
  } catch {
    // Storage can be blocked; the game goes on.
  }
}

/** Training stats and the leak finder count bot games only. */
export function notRoomHands<T extends { mode: string }>(hands: readonly T[]): T[] {
  return hands.filter((h) => h.mode !== 'room');
}
