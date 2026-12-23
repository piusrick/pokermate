import { useTranslation } from 'react-i18next';
import type { PlayerView } from '@pokermate/engine';
import { useSettings } from '../settings/store';
import { Card } from './Card';
import { useSeatName } from './format';
import type { Compact } from './useCompact';

/** Two or three boards, one under the other, when an all-in hand was run more than once. */
export function RunBoards({ view, compact }: { view: PlayerView; compact: Compact }) {
  const { t } = useTranslation();
  const name = useSeatName();
  const motion = useSettings((s) => s.motion);
  const boards = view.result?.boards ?? [];
  // Cards that were out before the choice are on every board and are already on the table.
  const shared = boards[0]?.filter((c) => boards.every((b) => b.includes(c))).length ?? 0;
  const small = compact === 'landscape' || (compact !== null && boards.length === 3);
  return (
    <ol className={`flex flex-col ${compact ? 'gap-0.5' : 'gap-1.5'}`} data-testid="boards">
      {boards.map((board, run) => {
        const winners = new Set(
          view.result!.pots.filter((p) => p.run === run).flatMap((p) => p.winners),
        );
        return (
          <li
            key={run}
            data-testid={`board-${run + 1}`}
            aria-label={t('table.board', { n: run + 1 })}
            className="flex flex-col items-center"
          >
            <div className="flex gap-1">
              {board.map((c, i) => (
                <Card
                  key={c}
                  card={c}
                  size={small ? 'xs' : 'sm'}
                  deal={i >= shared}
                  delayMs={run * 700 + Math.max(0, i - shared) * 90}
                />
              ))}
            </div>
            <span
              // The winner's name waits until this board's cards are out.
              style={motion === 'normal' ? { animationDelay: `${run * 700 + 600}ms` } : undefined}
              className={`animate-pop max-w-52 truncate font-semibold text-white ${compact ? 'text-[0.65rem] leading-tight' : 'text-xs'}`}
            >
              {t('table.boardWinner', { n: run + 1, names: [...winners].map(name).join(', ') })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
