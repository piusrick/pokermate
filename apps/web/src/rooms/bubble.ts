const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]|\p{Extended_Pictographic}/u;

/**
 * A chat message cut to one line of a speech bubble. `room` counts Latin letters; Chinese
 * characters and emoji take the space of two. The full message is in the chat panel.
 */
export function bubbleText(text: string, room: number): string {
  let used = 0;
  let out = '';
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    used += WIDE.test(segment) ? 2 : 1;
    if (used > room) return `${out.trimEnd()}…`;
    out += segment;
  }
  return out;
}
