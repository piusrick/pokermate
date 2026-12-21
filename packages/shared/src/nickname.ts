export const NICKNAME_MAX = 20;

/** Trim, drop control characters and cut to 20 characters; null when nothing is left. */
export function cleanNickname(raw: string): string | null {
  const s = raw
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
  const chars = [...s].slice(0, NICKNAME_MAX).join('');
  return chars.length ? chars : null;
}
