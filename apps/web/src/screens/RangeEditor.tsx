import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  actionRange,
  applyActionRange,
  CHART_ACTIONS,
  packFromJson,
  packToJson,
  paintCell,
  parseRange,
  playedCombos,
  rangeCombos,
  rangePercent,
  writeRange,
  type ChartAction,
  type RangePack,
} from '@pokermate/trainer';
import { download } from '../history/filters';
import { STARTER_PACK, useRangePacks } from '../drills/packs';
import { RangeGrid } from '../drills/RangeGrid';

const chip = (on: boolean) =>
  `min-h-11 rounded-xl px-4 font-medium ring-1 ${
    on ? 'bg-accent text-white ring-accent' : 'bg-panel text-ink ring-line hover:bg-accent-soft'
  }`;
const quiet =
  'min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line hover:bg-accent-soft disabled:opacity-40';

/** Range editor (docs/SPEC.md F3): paint a 13 x 13 grid, import and export packs. */
export function RangeEditor() {
  const { t } = useTranslation();
  const { packs, activeId, load, save, remove, setActive } = useRangePacks();
  const [packId, setPackId] = useState(activeId);
  const [chartId, setChartId] = useState<string | null>(null);
  const [action, setAction] = useState<ChartAction>('raise');
  const [freq, setFreq] = useState(1);
  const [draft, setDraft] = useState<{ base: string; value: string } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const pack = packs.find((p) => p.id === packId) ?? packs[0]!;
  const chart = pack.charts.find((c) => c.id === chartId) ?? pack.charts[0];
  const range = useMemo(
    () => (chart ? actionRange(chart, action) : new Map<string, number>()),
    [chart, action],
  );

  // The text box shows the selected action's range until the owner types; a new range resets it.
  const rangeText = useMemo(() => writeRange(range), [range]);
  const text = draft && draft.base === rangeText ? draft.value : rangeText;
  const setText = (value: string) => setDraft({ base: rangeText, value });

  const update = (next: RangePack) => void save(next);
  const editChart = (fn: (c: NonNullable<typeof chart>) => NonNullable<typeof chart>) => {
    if (!chart) return;
    update({ ...pack, charts: pack.charts.map((c) => (c.id === chart.id ? fn(c) : c)) });
  };

  const applyText = () => {
    const r = parseRange(text);
    if (!r.ok) {
      setMessage({ ok: false, text: t('ranges.textError', { error: r.error }) });
      return;
    }
    editChart((c) => applyActionRange(c, action, r.range));
    setMessage({ ok: true, text: t('ranges.textApplied') });
  };

  const importJson = async (file: File) => {
    const r = packFromJson(await file.text());
    if (!r.ok) {
      setMessage({ ok: false, text: t('ranges.importError', { error: r.error }) });
      return;
    }
    await save(r.pack);
    setPackId(r.pack.id);
    setChartId(null);
    setMessage({ ok: true, text: t('ranges.imported', { name: r.pack.name }) });
  };

  const copyPack = () => {
    const id = `owner-${Date.now().toString(36)}`;
    const copy: RangePack = {
      ...pack,
      id,
      name: t('ranges.copyName', { name: pack.name }),
      source: 'owner',
      charts: pack.charts.map((c) => ({ ...c, source: 'owner' })),
    };
    void save(copy);
    setPackId(id);
  };

  const edited = pack.id === STARTER_PACK.id && pack !== STARTER_PACK;
  const played = chart ? playedCombos(chart) : { combos: 0, percent: 0 };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <Link to="/drills" className="text-sm font-medium text-accent-strong hover:underline">
          ← {t('drills.title')}
        </Link>
        <h1 className="text-2xl font-bold text-ink">{t('ranges.title')}</h1>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
        <label className="block">
          <span className="text-sm font-semibold text-ink">{t('drills.pack')}</span>
          <select
            className="mt-1 block min-h-11 rounded-xl border border-line bg-panel px-3 text-ink"
            value={pack.id}
            onChange={(e) => {
              setPackId(e.target.value);
              setChartId(null);
            }}
          >
            {packs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={quiet}
          disabled={pack.id === activeId}
          onClick={() => void setActive(pack.id)}
        >
          {pack.id === activeId ? t('ranges.coachUses') : t('ranges.useForCoach')}
        </button>
        <button type="button" className={quiet} onClick={copyPack}>
          {t('ranges.copy')}
        </button>
        <button
          type="button"
          className={quiet}
          onClick={() => download(`${pack.id}.json`, packToJson(pack), 'application/json')}
        >
          {t('ranges.exportJson')}
        </button>
        <label className={`${quiet} inline-flex cursor-pointer items-center`}>
          {t('ranges.importJson')}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            data-testid="import-json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = '';
            }}
          />
        </label>
        {pack.id === STARTER_PACK.id ? (
          <button
            type="button"
            className={quiet}
            disabled={!edited}
            onClick={() => void remove(STARTER_PACK.id)}
          >
            {t('ranges.resetStarter')}
          </button>
        ) : (
          <button type="button" className={quiet} onClick={() => void remove(pack.id)}>
            {t('ranges.deletePack')}
          </button>
        )}
      </div>
      {pack.source === 'starter' && (
        <p className="text-sm text-muted">
          {t('ranges.starterNote')} {edited && t('ranges.starterEdited')}
        </p>
      )}
      {message && (
        <p
          role="status"
          className={`text-sm font-medium ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}
        >
          {message.text}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr_18rem]">
        <nav
          aria-label={t('ranges.charts')}
          className="rounded-2xl bg-panel/90 p-3 ring-1 ring-line"
        >
          <ul className="max-h-[32rem] space-y-1 overflow-auto">
            {pack.charts.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={c.id === chart?.id}
                  onClick={() => setChartId(c.id)}
                  className={`w-full rounded-lg px-2 py-1.5 text-left text-sm ${
                    c.id === chart?.id
                      ? 'bg-accent-soft font-semibold text-accent-strong'
                      : 'text-ink'
                  }`}
                >
                  {c.name}
                  {c.source === 'owner' && <span className="ml-1 text-xs text-muted">✎</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
          {chart ? (
            <>
              <h2 className="font-semibold text-ink">{chart.name}</h2>
              <p className="text-sm text-muted" data-testid="range-count">
                {t('ranges.played', { combos: played.combos, pct: played.percent })}
              </p>
              <div className="mt-3">
                <RangeGrid
                  chart={chart}
                  onPaint={(hand) => editChart((c) => paintCell(c, hand, action, freq))}
                />
              </div>
            </>
          ) : (
            <p className="text-muted">{t('ranges.noCharts')}</p>
          )}
        </div>

        <div className="space-y-4">
          <fieldset className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
            <legend className="sr-only">{t('ranges.paint')}</legend>
            <p className="font-semibold text-ink">{t('ranges.paint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {CHART_ACTIONS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={action === a}
                  className={chip(action === a)}
                  onClick={() => setAction(a)}
                >
                  {t(`drills.action.${a}`)}
                </button>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="text-sm text-ink">
                {t('ranges.frequency', { pct: Math.round(freq * 100) })}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={freq}
                onChange={(e) => setFreq(Number(e.target.value))}
                className="mt-1 block w-full accent-[var(--color-accent)]"
              />
            </label>
            <p className="mt-2 text-sm text-muted" data-testid="action-count">
              {t('ranges.actionCount', {
                action: t(`drills.action.${action}`),
                combos: Math.round(rangeCombos(range) * 10) / 10,
                pct: Math.round(rangePercent(range) * 10) / 10,
              })}
            </p>
          </fieldset>

          <div className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
            <label className="block">
              <span className="font-semibold text-ink">
                {t('ranges.asText', { action: t(`drills.action.${action}`) })}
              </span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                spellCheck={false}
                className="mt-1 block w-full rounded-xl border border-line bg-panel p-2 font-mono text-sm text-ink"
              />
            </label>
            <p className="mt-1 text-xs text-muted">{t('ranges.textHint')}</p>
            <button
              type="button"
              className="mt-2 min-h-11 rounded-xl bg-accent px-4 font-semibold text-white"
              onClick={applyText}
            >
              {t('ranges.applyText')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
