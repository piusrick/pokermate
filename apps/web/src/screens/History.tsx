import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Position } from '@pokermate/shared';
import { db } from '../db/database';
import type { StoredHand } from '../game/summary';
import {
  allTags,
  download,
  exportJson,
  exportText,
  filterHands,
  formatResult,
  formatWhen,
  heroNet,
  NO_FILTERS,
  potOf,
  type HistoryFilters,
  type ResultFilter,
} from '../history/filters';
import { cardText } from '../table/format';

const POSITIONS: Position[] = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

const field =
  'min-h-11 rounded-xl border border-line bg-panel px-3 text-ink focus-visible:outline-3 focus-visible:outline-accent';

/** Every stored hand, newest first, with filters, search and export. */
export function History() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  const [hands, setHands] = useState<StoredHand[] | null>(null);
  const [filters, setFilters] = useState<HistoryFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    void db()
      .hands.orderBy('startedAt')
      .reverse()
      .toArray()
      .then((list) => {
        if (live) setHands(list);
      });
    return () => {
      live = false;
    };
  }, []);

  const shown = useMemo(() => (hands ? filterHands(hands, filters) : []), [hands, filters]);
  const tags = useMemo(() => (hands ? allTags(hands) : []), [hands]);
  const set = <K extends keyof HistoryFilters>(key: K, value: HistoryFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  if (hands === null) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;

  const toExport = shown.filter((h) => selected.size === 0 || selected.has(h.id));
  const allShownSelected = shown.length > 0 && shown.every((h) => selected.has(h.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">{t('history.title')}</h1>

      <section
        aria-label={t('history.filters')}
        className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-panel/90 p-4 ring-1 ring-line sm:grid-cols-3 lg:grid-cols-5"
      >
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.from')}
          <input
            aria-label={t('history.from')}
            type="date"
            className={field}
            value={filters.from}
            onChange={(e) => set('from', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.to')}
          <input
            aria-label={t('history.to')}
            type="date"
            className={field}
            value={filters.to}
            onChange={(e) => set('to', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.position')}
          <select
            aria-label={t('history.position')}
            className={field}
            value={filters.position}
            onChange={(e) => set('position', e.target.value as Position | '')}
          >
            <option value="">{t('history.any')}</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {t(`positions.${p}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.result')}
          <select
            aria-label={t('history.result')}
            className={field}
            value={filters.result}
            onChange={(e) => set('result', e.target.value as ResultFilter)}
          >
            <option value="all">{t('history.any')}</option>
            <option value="won">{t('history.won')}</option>
            <option value="lost">{t('history.lost')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.tag')}
          <select
            aria-label={t('history.tag')}
            className={field}
            value={filters.tag}
            onChange={(e) => set('tag', e.target.value)}
          >
            <option value="">{t('history.any')}</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t('history.minPot')}
          <input
            aria-label={t('history.minPot')}
            type="number"
            min={0}
            step={1}
            className={field}
            value={filters.minPotBb || ''}
            onChange={(e) => set('minPotBb', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-sm text-muted sm:col-span-2">
          {t('history.search')}
          <input
            aria-label={t('history.search')}
            type="search"
            className={field}
            placeholder={t('history.searchHint')}
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-ink">
          <input
            type="checkbox"
            className="size-5"
            checked={filters.flaggedOnly}
            onChange={(e) => set('flaggedOnly', e.target.checked)}
          />
          {t('history.flaggedOnly')}
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-ink">
          <input
            type="checkbox"
            className="size-5"
            checked={filters.includePractice}
            onChange={(e) => set('includePractice', e.target.checked)}
          />
          {t('history.includePractice')}
        </label>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-muted" data-testid="history-count">
          {t('history.count', { shown: shown.length, total: hands.length })}
        </p>
        <span className="flex-1" />
        <p className="text-sm text-muted">
          {selected.size > 0
            ? t('history.exportSelected', { n: toExport.length })
            : t('history.exportShown', { n: toExport.length })}
        </p>
        <button
          type="button"
          disabled={toExport.length === 0}
          className="min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line disabled:opacity-50"
          onClick={() =>
            download(`pokermate-hands-${stamp}.json`, exportJson(toExport), 'application/json')
          }
        >
          {t('history.exportJson')}
        </button>
        <button
          type="button"
          disabled={toExport.length === 0}
          className="min-h-11 rounded-xl px-4 font-medium text-ink ring-1 ring-line disabled:opacity-50"
          onClick={() =>
            download(`pokermate-hands-${stamp}.txt`, exportText(toExport), 'text/plain')
          }
        >
          {t('history.exportText')}
        </button>
      </div>

      {hands.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-panel/90 p-8 text-center ring-1 ring-line">
          <p className="text-ink">{t('history.empty')}</p>
          <Link
            to="/play"
            className="mt-4 inline-block rounded-xl bg-accent px-5 py-3 font-semibold text-white"
          >
            {t('nav.play')}
          </Link>
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl bg-panel/90 ring-1 ring-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th className="p-3">
                  <input
                    type="checkbox"
                    className="size-5"
                    aria-label={t('history.selectAll')}
                    checked={allShownSelected}
                    onChange={() =>
                      setSelected(allShownSelected ? new Set() : new Set(shown.map((h) => h.id)))
                    }
                  />
                </th>
                <th className="p-3 font-medium">{t('history.when')}</th>
                <th className="p-3 font-medium">{t('history.position')}</th>
                <th className="p-3 font-medium">{t('history.cards')}</th>
                <th className="p-3 font-medium">{t('history.board')}</th>
                <th className="p-3 text-right font-medium">{t('history.pot')}</th>
                <th className="p-3 text-right font-medium">{t('history.result')}</th>
                <th className="p-3">
                  <span className="sr-only">{t('history.open')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((h) => {
                const net = heroNet(h);
                const tone = net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-700' : 'text-ink';
                const hole = h.holeCards[h.heroSeat];
                return (
                  <tr
                    key={h.id}
                    className="border-b border-line/60 last:border-0"
                    data-testid="history-row"
                  >
                    <td className="p-3">
                      <input
                        type="checkbox"
                        className="size-5"
                        aria-label={t('history.select')}
                        checked={selected.has(h.id)}
                        onChange={() => toggle(h.id)}
                      />
                    </td>
                    <td className="p-3 whitespace-nowrap text-ink">
                      {formatWhen(h.startedAt)}
                      {h.flagged && (
                        <span className="ml-2" title={t('table.flagged')}>
                          ⚑
                        </span>
                      )}
                      {h.isReplay && (
                        <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-strong">
                          {t('history.practice')}
                        </span>
                      )}
                      {h.mode === 'room' && (
                        <span
                          data-testid="room-badge"
                          className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900"
                        >
                          {t('rooms.badge')}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-ink">{h.heroPosition ?? '–'}</td>
                    <td
                      className="p-3 font-semibold whitespace-nowrap text-ink"
                      data-testid="history-cards"
                    >
                      {hole ? hole.map(cardText).join(' ') : '–'}
                    </td>
                    <td className="p-3 whitespace-nowrap text-ink">
                      {h.board.length > 0 ? h.board.map(cardText).join(' ') : '–'}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap text-ink">
                      {new Intl.NumberFormat(lang).format(potOf(h))}
                    </td>
                    <td className={`p-3 text-right font-semibold whitespace-nowrap ${tone}`}>
                      {formatResult(net, h.bigBlind, lang)}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <Link
                        to={`/drills/spot?hand=${h.id}`}
                        aria-label={t('history.analyseLabel')}
                        className="inline-flex min-h-11 items-center rounded-xl px-3 font-medium text-accent-strong hover:bg-accent-soft"
                      >
                        {t('history.analyse')}
                      </Link>
                      <Link
                        to={`/history/${h.id}`}
                        className="inline-flex min-h-11 items-center rounded-xl px-3 font-medium text-accent-strong hover:bg-accent-soft"
                      >
                        {t('history.open')}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 && (
            <p className="p-6 text-center text-muted">{t('history.noMatch')}</p>
          )}
        </div>
      )}
    </div>
  );
}
