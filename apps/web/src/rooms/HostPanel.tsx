import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { quiet, primary, section, input } from '../settings/ui';
import { useFormatAmount } from '../table/format';
import { useRoom } from './store';

/** Start, pause, resume and end; join requests; remove players; rebuys; blinds for the next hand. */
export function HostPanel() {
  const { t } = useTranslation();
  const room = useRoom((s) => s.room)!;
  const players = useRoom((s) => s.players);
  const requests = useRoom((s) => s.requests);
  const me = useRoom((s) => s.playerId);
  const others = players.filter((p) => p.playerId !== me);
  const host = useRoom((s) => s.host);
  const [sb, setSb] = useState(String(room.settings.smallBlind));
  const [bb, setBb] = useState(String(room.settings.bigBlind));
  const [confirmEnd, setConfirmEnd] = useState(false);
  const status = room.status;
  const fmt = useFormatAmount(room.settings.bigBlind);

  return (
    <section className={section} aria-labelledby="host-title" data-testid="host-panel">
      <h2 id="host-title" className="mb-3 text-sm font-semibold text-ink">
        {t('rooms.host.title')}
      </h2>
      <div className="flex flex-wrap gap-2">
        {status === 'waiting' && (
          <button
            type="button"
            className={primary}
            data-testid="host-start"
            onClick={() => host('start')}
          >
            {t('rooms.host.start')}
          </button>
        )}
        {status === 'running' && (
          <button type="button" className={quiet} onClick={() => host('pause')}>
            {t('rooms.host.pause')}
          </button>
        )}
        {status === 'paused' && (
          <button type="button" className={primary} onClick={() => host('resume')}>
            {t('rooms.host.resume')}
          </button>
        )}
        {status !== 'ended' &&
          (confirmEnd ? (
            <div className="flex w-full flex-col gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {t('rooms.host.endConfirm')}
              <div className="flex gap-2">
                <button type="button" className={primary} onClick={() => host('end')}>
                  {t('rooms.host.endYes')}
                </button>
                <button type="button" className={quiet} onClick={() => setConfirmEnd(false)}>
                  {t('rooms.host.endNo')}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={quiet} onClick={() => setConfirmEnd(true)}>
              {t('rooms.host.end')}
            </button>
          ))}
      </div>

      <h3 className="mt-4 mb-2 text-sm font-semibold text-ink">{t('rooms.host.requests')}</h3>
      {requests.length === 0 ? (
        <p className="text-sm text-muted">{t('rooms.host.noRequests')}</p>
      ) : (
        <ul className="space-y-2" data-testid="host-requests">
          {requests.map((r) => (
            <li key={r.requestId} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{r.nickname}</span>
              <button
                type="button"
                className={primary}
                onClick={() => host('approveJoin', r.requestId)}
              >
                {t('rooms.host.approve', { name: r.nickname })}
              </button>
              <button
                type="button"
                className={quiet}
                onClick={() => host('declineJoin', r.requestId)}
              >
                {t('rooms.host.decline', { name: r.nickname })}
              </button>
            </li>
          ))}
        </ul>
      )}

      {others.length > 0 && (
        <h3 className="mt-4 mb-2 text-sm font-semibold text-ink">{t('rooms.table.players')}</h3>
      )}
      <ul className="space-y-2">
        {others.map((p) => (
          <li key={p.playerId} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink">{p.nickname}</span>
            {p.rebuyRequested > 0 && (
              <button
                type="button"
                className={primary}
                onClick={() => host('approveRebuy', p.playerId)}
              >
                {t('rooms.host.approveRebuy', {
                  name: p.nickname,
                  chips: fmt(p.rebuyRequested * room.settings.startingStack),
                })}
              </button>
            )}
            <button type="button" className={quiet} onClick={() => host('remove', p.playerId)}>
              {t('rooms.host.remove', { name: p.nickname })}
            </button>
          </li>
        ))}
      </ul>

      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          host('setBlinds', undefined, {
            smallBlind: Math.round(Number(sb)),
            bigBlind: Math.round(Number(bb)),
          });
        }}
      >
        <fieldset className="flex flex-wrap items-end gap-2">
          <legend className="mb-1 text-sm font-semibold text-ink">{t('rooms.host.blinds')}</legend>
          <label className="flex flex-col text-xs text-muted">
            {t('rooms.create.smallBlind')}
            <input
              type="number"
              min={1}
              className={`${input} w-28`}
              value={sb}
              onChange={(e) => setSb(e.target.value)}
            />
          </label>
          <label className="flex flex-col text-xs text-muted">
            {t('rooms.create.bigBlind')}
            <input
              type="number"
              min={2}
              className={`${input} w-28`}
              value={bb}
              onChange={(e) => setBb(e.target.value)}
            />
          </label>
          <button type="submit" className={quiet}>
            {t('rooms.host.setBlinds')}
          </button>
        </fieldset>
      </form>
      {room.nextBlinds && (
        <p className="mt-2 text-sm text-muted">
          {t('rooms.host.nextBlinds', {
            sb: room.nextBlinds.smallBlind,
            bb: room.nextBlinds.bigBlind,
          })}
        </p>
      )}
    </section>
  );
}
