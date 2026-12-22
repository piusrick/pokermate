import { useSyncExternalStore } from 'react';

/** Matches the `phone` and `short` variants in styles.css. */
export const PHONE_QUERY = '(max-width: 639px), (max-height: 500px) and (orientation: landscape)';
export const SHORT_QUERY = '(max-height: 500px) and (orientation: landscape)';

export type Compact = 'portrait' | 'landscape' | null;

function media(query: string): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query)
    : null;
}

function subscribe(onChange: () => void): () => void {
  const lists = [media(PHONE_QUERY), media(SHORT_QUERY)];
  lists.forEach((l) => l?.addEventListener('change', onChange));
  return () => lists.forEach((l) => l?.removeEventListener('change', onChange));
}

function snapshot(): Compact {
  if (!media(PHONE_QUERY)?.matches) return null;
  return media(SHORT_QUERY)?.matches ? 'landscape' : 'portrait';
}

/** The phone layout in use: upright, sideways, or none (tablet and desktop). */
export function useCompact(): Compact {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
