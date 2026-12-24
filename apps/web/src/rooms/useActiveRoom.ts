import { useSyncExternalStore } from 'react';
import { activeRoom, onActiveRoom } from './key';

/** The code of the private room this browser is in, in any tab; null when in none. */
export function useActiveRoom(): string | null {
  return useSyncExternalStore(onActiveRoom, activeRoom, () => null);
}
