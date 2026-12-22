import emojiJson from '../../../data/rooms/emoji.json';

export const EMOJI: { code: string; glyph: string }[] = emojiJson.emoji;
export const EMOJI_CODES: readonly string[] = EMOJI.map((e) => e.code);

export function isEmojiCode(value: unknown): value is string {
  return typeof value === 'string' && EMOJI_CODES.includes(value);
}
