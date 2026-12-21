/** Shared class names for Settings and first-run controls. */
export const chip = (on: boolean) =>
  'min-h-11 rounded-xl border-2 px-4 font-medium transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  (on
    ? 'border-accent bg-accent-soft text-accent-strong'
    : 'border-line bg-panel text-ink hover:border-accent/60');

export const section = 'rounded-2xl bg-panel/90 p-5 ring-1 ring-line';

export const primary =
  'min-h-11 rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';

export const quiet =
  'min-h-11 rounded-xl bg-panel px-4 font-medium text-ink ring-1 ring-line hover:bg-accent-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';

export const input =
  'min-h-11 rounded-xl border border-line bg-panel px-3 text-ink focus-visible:outline-3 focus-visible:outline-accent';
