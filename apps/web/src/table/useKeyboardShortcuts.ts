import { useEffect, useLayoutEffect, useRef } from 'react';

export type ShortcutMap = Partial<Record<string, () => void>>;

/**
 * Window-level shortcuts. Keys are matched case-insensitively ("f", "1", "enter").
 * While typing in a text box only Enter and Escape are handled, so numbers can be typed.
 */
export function useKeyboardShortcuts(map: ShortcutMap, enabled = true): void {
  const ref = useRef(map);
  useLayoutEffect(() => {
    ref.current = map;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      // A pop-up is open over the screen: keys belong to it, not to the hand behind it.
      if (document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement && (target.type === 'number' || target.type === 'text');
      if (typing && key !== 'enter' && key !== 'escape') return;
      // Let a focused button handle its own Enter press.
      if (key === 'enter' && target instanceof HTMLButtonElement) return;
      const handler = ref.current[key];
      if (handler) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
