import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCompact } from './useCompact';

export interface Panel {
  id: string;
  /** Locale key for the tab name. */
  labelKey: string;
  node: ReactNode;
  /** Something new to look at (for example unread messages), shown on the tab. */
  badge?: { count: number; label: string } | undefined;
}

/**
 * The panels beside the table. On a phone they become tabs under the table, one shown at a time
 * (the first is open to begin with); on larger screens they are all shown, one under another, in a
 * column no taller than the window. Always in the dark colours, to go with the table.
 */
export function PanelTabs({
  panels,
  className = '',
  top,
}: {
  panels: Panel[];
  className?: string;
  /** Something above the panels on larger screens. */
  top?: ReactNode;
}) {
  const { t } = useTranslation();
  const compact = useCompact();
  const base = useId();
  const [open, setOpen] = useState(panels[0]?.id ?? '');
  const look = `dark table-stage flex w-full flex-col rounded-3xl text-ink ${className}`;
  if (!compact)
    return (
      <aside
        className={`${look} gap-3 p-3 *:shrink-0 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto`}
      >
        {top}
        {panels.map((p) => p.node)}
      </aside>
    );
  const current = panels.find((p) => p.id === open) ?? panels[0];
  return (
    <aside className={`${look} gap-2 p-2`}>
      <div role="tablist" aria-label={t('table.panels')} className="flex gap-1 overflow-x-auto">
        {panels.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            id={`${base}-${p.id}-tab`}
            aria-selected={p.id === current?.id}
            aria-controls={p.id === current?.id ? `${base}-${p.id}` : undefined}
            onClick={() => setOpen(p.id)}
            className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-ink ring-1 ring-line aria-selected:bg-accent-soft aria-selected:text-accent-strong aria-selected:ring-accent"
          >
            {t(p.labelKey)}
            {p.badge && p.badge.count > 0 && (
              <span
                className="ml-1.5 inline-block min-w-5 rounded-full bg-accent px-1.5 text-center text-xs font-semibold text-white"
                data-testid={`badge-${p.id}`}
              >
                <span aria-hidden="true">{p.badge.count}</span>
                <span className="sr-only">{p.badge.label}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {current && (
        <div
          role="tabpanel"
          id={`${base}-${current.id}`}
          aria-labelledby={`${base}-${current.id}-tab`}
        >
          {current.node}
        </div>
      )}
    </aside>
  );
}
