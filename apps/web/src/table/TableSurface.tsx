import type { Compact } from './useCompact';

/**
 * The table itself: a wide rounded table with a padded dark rail, a wooden edge below it and a
 * green felt with a line round it. Drawn with CSS only (no image files). Decorative.
 */
export function TableSurface({ compact, inset }: { compact: Compact; inset: string }) {
  const upright = compact === 'portrait';
  const round = upright ? 'rounded-[50%/32%]' : 'rounded-[32%/50%]';
  return (
    <div
      aria-hidden="true"
      data-testid="table-surface"
      className={`absolute ${inset} ${upright ? '' : 'transform-[perspective(90rem)_rotateX(16deg)]'}`}
    >
      <div
        className={`absolute inset-0 ${compact ? 'translate-y-2' : 'translate-y-5'} ${round} bg-[linear-gradient(to_bottom,#1a1210_70%,#6b4428_90%,#2c1a10)] shadow-[0_18px_40px_8px_rgb(0_0_0/0.55)]`}
      />
      <div
        className={`absolute inset-0 ${round} bg-[linear-gradient(to_bottom,#4a4e55,#23262b_18%,#15171a_60%,#2b2e34)] shadow-[inset_0_2px_3px_rgb(255_255_255/0.3),inset_0_-3px_6px_rgb(0_0_0/0.7)]`}
      />
      <div
        className={`absolute ${compact ? 'inset-2.5' : 'inset-6'} ${round} bg-[radial-gradient(ellipse_at_50%_40%,#23915c,#14704a_55%,#0b5136)] shadow-[inset_0_4px_18px_rgb(0_0_0/0.55),0_0_0_2px_rgb(0_0_0/0.45)]`}
      />
      <div
        className={`absolute ${compact ? 'inset-5' : 'inset-12'} ${round} border border-white/15`}
      />
    </div>
  );
}
