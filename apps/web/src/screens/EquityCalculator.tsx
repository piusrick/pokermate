import { useTranslation } from 'react-i18next';
import { EquityPanel } from '../drills/EquityPanel';

/** Equity calculator (docs/SPEC.md F8): hands or ranges, board and dead cards, in a worker. */
export function EquityCalculator() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-6">
      <h1 className="text-2xl font-bold text-ink">{t('equity.title')}</h1>
      <p className="text-muted">{t('equity.intro')}</p>
      <EquityPanel />
    </div>
  );
}
