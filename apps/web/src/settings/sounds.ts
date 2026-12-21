import { useEffect, useRef } from 'react';
import type { HandState } from '@pokermate/engine';
import { useSettings } from './store';

/**
 * Short table sounds made in code with the Web Audio API (no sound files, owner approved
 * 21/12/2026). Off by default; Settings > Sound switches them on.
 */
export type SoundKind = 'deal' | 'turn' | 'win';

const TONES: Record<SoundKind, { freq: number[]; ms: number }> = {
  deal: { freq: [520], ms: 60 },
  turn: { freq: [660, 880], ms: 110 },
  win: { freq: [523, 659, 784], ms: 120 },
};

let ctx: AudioContext | null = null;

/** Sounds played in this visit; tests read it instead of listening. */
export const soundLog: SoundKind[] = [];

export function playSound(kind: SoundKind): void {
  if (!useSettings.getState().sound) return;
  soundLog.push(kind);
  const AC = globalThis.AudioContext as typeof AudioContext | undefined;
  if (!AC) return;
  try {
    ctx ??= new AC();
    const { freq, ms } = TONES[kind];
    freq.forEach((f, i) => {
      const start = ctx!.currentTime + (i * ms) / 1000;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(start);
      osc.stop(start + ms / 1000);
    });
  } catch {
    // Audio can be blocked until the page has been clicked; sounds are optional.
  }
}

/** Play the deal, your-turn and win sounds as the hand moves on. */
export function useTableSounds(hand: HandState, heroSeat: number): void {
  const board = hand.board.length;
  const heroTurn = hand.status === 'betting' && hand.toAct === heroSeat;
  const heroWon = hand.status === 'complete' && (hand.result?.netResult[heroSeat] ?? 0) > 0;
  const last = useRef({ seed: hand.seed, board, heroTurn, heroWon });
  useEffect(() => {
    const prev = last.current;
    last.current = { seed: hand.seed, board, heroTurn, heroWon };
    if (prev.seed !== hand.seed || board > prev.board) playSound('deal');
    if (heroTurn && !prev.heroTurn) playSound('turn');
    if (heroWon && !prev.heroWon) playSound('win');
  }, [hand.seed, board, heroTurn, heroWon]);
}
