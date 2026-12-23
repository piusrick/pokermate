/** Longest chat message, in characters (an emoji counts as one or more). */
export const CHAT_MAX = 200;
/** How many of the latest messages a room remembers while it is open. */
export const CHAT_KEEP = 50;
/** A player may send this many messages in this many milliseconds. */
export const CHAT_RATE = { count: 5, windowMs: 5000 };

/** One line of room chat. Always plain text: the app never turns it into a link. */
export interface ChatMessage {
  /** Counts up within a room. */
  id: number;
  playerId: string;
  /** The sender's nickname, kept here so the line still reads right after they leave. */
  nickname: string;
  text: string;
}

/**
 * One line of plain text: control and invisible characters go (except the joiner inside emoji),
 * spaces are tidied and it is cut to 200 characters. Null when nothing readable is left.
 */
export function cleanChat(raw: string): string | null {
  const s = raw
    .replace(/\p{Cc}/gu, ' ')
    .replace(/(?!\u200d)\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const text = [...s].slice(0, CHAT_MAX).join('').trim();
  return /[^\s\u200d]/u.test(text) ? text : null;
}
