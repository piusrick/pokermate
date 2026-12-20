/** A per-decision seed derived from the hand's bot seed, so a reload makes the same bot choices. */
export function decisionSeed(botSeed: string, n: number): string {
  const words: number[] = [0, 8, 16, 24].map((i) => parseInt(botSeed.slice(i, i + 8), 16) >>> 0);
  words[0] = (words[0]! ^ Math.imul(n + 1, 0x9e3779b9)) >>> 0;
  words[3] = (words[3]! ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  if (!words.some((w) => w !== 0)) words[1] = 1;
  return words.map((w) => w.toString(16).padStart(8, '0')).join('');
}
