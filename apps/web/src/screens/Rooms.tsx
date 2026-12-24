import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { normaliseCode } from '@pokermate/protocol';
import { primary, quiet, section } from '../settings/ui';
import { CreateRoom } from '../rooms/CreateRoom';
import { JoinRoom } from '../rooms/JoinRoom';
import { Ledger } from '../rooms/Ledger';
import { hostedRooms, setActiveRoom } from '../rooms/key';
import { useActiveRoom } from '../rooms/useActiveRoom';
import { RoomTable } from '../rooms/RoomTable';
import { resumeActiveRoom, useRoom } from '../rooms/store';

/** Private rooms: lobby (create, join, rooms I host), waiting, the room table and the end results. */
export function Rooms() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { code: linkCode = '' } = useParams();
  // The lobby opens with two choices; an invite link goes straight to the join form.
  const [choice, setChoice] = useState<'create' | 'join' | null>(null);
  const phase = useRoom((s) => s.phase);
  const error = useRoom((s) => s.error);
  const code = useRoom((s) => s.code);
  const summary = useRoom((s) => s.summary);
  const playerId = useRoom((s) => s.playerId);
  const room = useRoom((s) => s.room);
  const players = useRoom((s) => s.players);
  const active = useActiveRoom();
  // Read on each render: the list changes when a room is created or found closed.
  const hosted = hostedRooms();

  // After a reload, go straight back to the room this browser was in.
  useEffect(() => {
    resumeActiveRoom();
  }, []);

  // Keep the address showing the room code, so it can be shared or reloaded.
  useEffect(() => {
    if (phase === 'in' && code && normaliseCode(linkCode) !== code)
      void navigate(`/rooms/${code}`, { replace: true });
  }, [phase, code, linkCode, navigate]);

  const back = () => {
    useRoom.getState().reset();
    void navigate('/rooms');
  };

  const errorNote = error ? (
    <p
      role="alert"
      className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
    >
      {t(`rooms.errors.${error}`)}
    </p>
  ) : null;

  if (phase === 'in') return <RoomTable />;

  if (phase === 'connecting')
    return (
      <div className="mx-auto max-w-xl p-8 text-center text-muted" role="status">
        {t('rooms.connecting')}
      </div>
    );

  if (phase === 'waiting')
    return (
      <div className="mx-auto max-w-xl p-6">
        <div className={section} role="status">
          <h1 className="text-xl font-semibold text-ink">{t('rooms.waiting.title')}</h1>
          <p className="mt-2 text-muted">{t('rooms.waiting.body')}</p>
          <button
            type="button"
            className={`${quiet} mt-4`}
            onClick={() => {
              useRoom.getState().leave();
              void navigate('/rooms');
            }}
          >
            {t('rooms.waiting.cancel')}
          </button>
        </div>
      </div>
    );

  if (phase === 'declined' || phase === 'removed' || phase === 'closed')
    return (
      <div className="mx-auto max-w-xl p-6">
        <div className={section} role="status">
          <p className="text-ink">{t(`rooms.${phase}`)}</p>
          <button type="button" className={`${primary} mt-4`} onClick={back}>
            {t('rooms.backToRooms')}
          </button>
        </div>
      </div>
    );

  if (phase === 'ended') {
    const nameOf = (id: string, fallback: string) =>
      players.find((p) => p.playerId === id)?.nickname ?? fallback;
    return (
      <div className="mx-auto max-w-3xl p-6">
        <section className={section} aria-labelledby="summary-title">
          <h1 id="summary-title" className="text-xl font-semibold text-ink">
            {t('rooms.summary.title')}
          </h1>
          <p className="mt-2 text-sm text-muted">{t('rooms.summary.intro')}</p>
          <div className="mt-4">
            <Ledger
              rows={(summary ?? []).map((r) => ({
                ...r,
                nickname: nameOf(r.playerId, r.nickname),
              }))}
              bigBlind={room?.settings.bigBlind ?? 300}
              display="chips"
              me={playerId}
              showBb
              testId="room-summary"
            />
          </div>
          <p className="mt-4 text-sm text-muted">{t('rooms.summary.history')}</p>
          <button type="button" className={`${primary} mt-4`} onClick={back}>
            {t('rooms.backToRooms')}
          </button>
        </section>
      </div>
    );
  }

  // Lobby.
  const shown = linkCode ? 'join' : choice;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold text-ink">{t('rooms.title')}</h1>
        <p className="mt-1 text-muted">{t('rooms.intro')}</p>
        <p className="mt-2 text-sm text-muted">{t('rooms.offline')}</p>
      </header>
      {errorNote}
      {/* The room server cannot be reached: without this the calculator would stay locked. */}
      {active && error === 'noServer' && (
        <div className={`${section} flex flex-wrap items-center gap-3`}>
          <p className="min-w-0 flex-1 text-sm text-ink">
            {t('rooms.stale.body', { code: active })}
          </p>
          <button type="button" className={quiet} onClick={() => setActiveRoom(null)}>
            {t('rooms.stale.forget')}
          </button>
        </div>
      )}
      {shown === null ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="room-choice">
          <button
            type="button"
            onClick={() => setChoice('create')}
            className="flex min-h-24 flex-col items-start justify-center gap-1 rounded-2xl bg-accent px-5 py-4 text-left text-white shadow hover:bg-accent-deep"
          >
            <span className="text-xl font-bold">{t('rooms.create.title')}</span>
            <span className="text-sm">{t('rooms.choice.createHint')}</span>
          </button>
          <button
            type="button"
            onClick={() => setChoice('join')}
            className="flex min-h-24 flex-col items-start justify-center gap-1 rounded-2xl bg-amber-100 px-5 py-4 text-left text-amber-900 shadow ring-1 ring-amber-200 hover:bg-amber-200"
          >
            <span className="text-xl font-bold">{t('rooms.join.title')}</span>
            <span className="text-sm">{t('rooms.choice.joinHint')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {!linkCode && (
            <button type="button" className={`${quiet} self-start`} onClick={() => setChoice(null)}>
              {t('rooms.choice.back')}
            </button>
          )}
          {shown === 'join' ? (
            <JoinRoom
              key={linkCode}
              initialCode={normaliseCode(linkCode)}
              onJoin={(c, name, password) => useRoom.getState().join(c, name, password)}
            />
          ) : (
            <CreateRoom
              onCreate={(name, settings, password) =>
                useRoom.getState().create(name, settings, password)
              }
            />
          )}
        </div>
      )}
      <section className={section} aria-labelledby="hosted-title">
        <h2 id="hosted-title" className="mb-3 text-lg font-semibold text-ink">
          {t('rooms.hosted.title')}
        </h2>
        {hosted.length === 0 ? (
          <p className="text-sm text-muted">{t('rooms.hosted.none')}</p>
        ) : (
          <ul className="flex flex-wrap gap-2" data-testid="hosted-rooms">
            {hosted.map((r) => (
              <li key={r.code}>
                <button
                  type="button"
                  className={quiet}
                  onClick={() => useRoom.getState().resume(r.code)}
                >
                  {t('rooms.hosted.open', { code: r.code })}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
