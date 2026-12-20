import { applyAction, createHand, evaluate, legalActions, playerView } from '@pokermate/engine';
import { decideNow } from './game/botRunner';

/** Only in `vite build --mode e2e`: lets the browser tests time the evaluator and bot decisions. */
export function installE2eHooks(): void {
  (globalThis as Record<string, unknown>).__pokermate = {
    evaluate,
    decideNow,
    createHand,
    applyAction,
    legalActions,
    playerView,
  };
}
