import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useRangePacks } from '../drills/packs';
import { PreflopLookup } from '../drills/PreflopLookup';
import { section } from '../settings/ui';

/** The coach's preflop charts to look up, by seat and situation. */
export function PreflopTable() {
  const { t } = useTranslation();
  const { active, loaded, load } = useRangePacks();
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <Link to="/drills" className="text-sm font-medium text-accent-strong hover:underline">
        ← {t('drills.title')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('preflopTable.title')}</h1>
      <div className={section}>
        {loaded ? (
          <PreflopLookup pack={active} />
        ) : (
          <p className="text-muted">{t('table.loading')}</p>
        )}
      </div>
    </div>
  );
}
