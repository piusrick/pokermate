import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EMOJI, TIME_CHIP_SEC } from '@pokermate/protocol';
import type { AmountDisplay } from '../game/setup';
import { chip, quiet, section } from '../settings/ui';
import { ActionBar } from '../table/ActionBar';
import { AmountDisplayContext, HeroSeatContext, SeatNamesContext } from '../table/format';
import { HandLog } from '../table/HandLog';
import { TableView } from '../table/TableView';
import { HostPanel } from './HostPanel';
import { Ledger } from './Ledger';
import { RoomChat } from './RoomChat';
import { bubbleText } from './bubble';
import { RebuyPicker } from './RebuyPicker';
import { RunChoice } from './RunChoice';
import { PanelTabs } from '../table/PanelTabs';
import { useCompact } from '../table/useCompact';
import { copyText } from '../lib/copyText';
import { useRoom } from './store';

const DISPLAY_KEY = 'pokermate.roomDisplay';

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** The room table: same look as the bot table, no coach, plus timers, host controls and reactions. */
export function RoomTable() {
  const { t } = useTranslation();
  const room = useRoom((s) => s.room);
  const players = useRoom((s) => s.players);
  const me = useRoom((s) => s.playerId);
  const view = useRoom((s) => s.view);
  const handId = useRoom((s) => s.handId);
  const timer = useRoom((s) => s.timer);
  const runs = useRoom((s) => s.runs);
  const pickRuns = useRoom((s) => s.pickRuns);
  const emoji = useRoom((s) => s.emoji);
  const said = useRoom((s) => s.said);
  // Your own messages are never unread.
  const unread = useRoom(
    (s) => s.chat.filter((m) => m.id > (s.chatSeen ?? 0) && m.playerId !== s.playerId).length,
  );
  const compact = useCompact();
  const connected = useRoom((s) => s.connected);
  const send = useRoom((s) => s.send);
  const act = useRoom((s) => s.act);
  const leave = useRoom((s) => s.leave);
  const [copied, setCopied] = useState(false);
  /** The deadline a time chip was last used on. */
  const [chipAt, setChipAt] = useState<number | null>(null);
  const [display, setDisplay] = useState<AmountDisplay>(() =>
    localStorage.getItem(DISPLAY_KEY) === 'bb' ? 'bb' : 'chips',
  );
  const now = useNow(timer !== null || runs !== null || emoji !== null || said !== null);

  const mine = players.find((p) => p.playerId === me);
  const names = useMemo(
    () =>
      Object.fromEntries(players.filter((p) => p.seat !== null).map((p) => [p.seat!, p.nickname])),
    [players],
  );
  if (!room) return <p className="p-8 text-center text-muted">{t('rooms.connecting')}</p>;
  const isHost = me === room.hostPlayerId;
  const mySeat = mine?.seat ?? null;
  const taken = new Set(players.map((p) => p.seat).filter((s) => s !== null));
  const free = Array.from({ length: room.settings.tableSize }, (_, i) => i).filter(
    (s) => !taken.has(s),
  );
  const link = `${location.origin}/rooms/${room.code}`;
  // The newest reaction or chat message shows for a few seconds in its sender's speech bubble.
  const bubbles = [
    ...(emoji && now - emoji.at < 3000
      ? [{ ...emoji, text: EMOJI.find((e) => e.code === emoji.code)?.glyph ?? '' }]
      : []),
    ...(said && now - said.at < 6000
      ? [{ ...said, text: bubbleText(said.text, compact ? 13 : 19) }]
      : []),
  ].sort((a, b) => b.at - a.at);
  const bubble = bubbles[0];
  const bubbleSeat = players.find((p) => p.playerId === bubble?.playerId)?.seat ?? null;
  const remark = bubble && bubbleSeat !== null ? { seat: bubbleSeat, text: bubble.text } : null;
  const timerName = timer
    ? timer.seat === mySeat
      ? t('table.you')
      : (names[timer.seat] ?? '')
    : '';
  const secondsLeft = timer ? Math.max(0, Math.ceil((timer.deadline - now) / 1000)) : 0;
  const myTurn =
    view?.legal && room.status === 'running' && view.status === 'betting' && view.toAct === mySeat;
  // Chips in = starting stack plus rebuys; players who have not sat down yet have none.
  const ledger = players
    .filter((p) => p.seat !== null)
    .map((p) => {
      const chipsIn = (p.rebuys + 1) * room.settings.startingStack;
      return { ...p, chipsIn, net: p.stack - chipsIn };
    });
  const timeChip = myTurn && timer && mine && mine.timeChipsLeft > 0 && (
    <button
      type="button"
      className={quiet}
      // Off until the longer time arrives, so a double tap spends one chip.
      disabled={chipAt === timer.deadline}
      onClick={() => {
        setChipAt(timer.deadline);
        send({ t: 'timeChip', handId: handId! });
      }}
    >
      {t('rooms.table.useTimeChip', { s: TIME_CHIP_SEC, n: mine.timeChipsLeft })}
    </button>
  );
  const logHand = view && {
    ...view,
    players: view.players.map((p) => ({ seat: p.seat, hole: p.holeCards ?? [] })),
  };

  // At the top on computers, so the host need not scroll past the host controls to type; a tab
  // after Players on phones.
  const chatPanel = {
    id: 'chat',
    labelKey: 'table.tabs.chat',
    badge: { count: unread, label: t('rooms.chat.unread', { count: unread }) },
    node: <RoomChat key="chat" />,
  };

  const copy = async () => {
    setCopied(await copyText(link));
  };
  const chooseDisplay = (d: AmountDisplay) => {
    setDisplay(d);
    localStorage.setItem(DISPLAY_KEY, d);
  };

  return (
    <HeroSeatContext.Provider value={mySeat ?? -1}>
      <SeatNamesContext.Provider value={names}>
        <AmountDisplayContext.Provider value={display}>
          <div className="flex flex-col gap-4 p-4 xl:flex-row xl:items-start phone:gap-3 phone:p-2 phone:pb-32">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-xl font-bold text-ink short:text-base" data-testid="room-code">
                  {t('rooms.table.code', { code: room.code })}
                </h1>
                <button type="button" className={quiet} onClick={() => void copy()}>
                  {copied ? t('rooms.table.copied') : t('rooms.table.copyLink')}
                </button>
                <span
                  className="rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong"
                  data-testid="room-status"
                >
                  {t(`rooms.table.status.${room.status}`)}
                </span>
                {!connected && (
                  <span role="status" className="text-sm font-semibold text-red-700">
                    {t('rooms.errors.offline')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-muted short:hidden">{t('rooms.table.noCoach')}</p>

              {view ? (
                <TableView
                  key={handId}
                  view={view}
                  tableSize={room.settings.tableSize}
                  botProfiles={{}}
                  thinking={false}
                  remark={remark}
                  dealer={{}}
                  live
                />
              ) : (
                <p className="my-12 text-center text-muted">{t('rooms.table.noHand')}</p>
              )}

              {timer && view?.status === 'betting' && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-3 phone:mt-9">
                  <p
                    role="timer"
                    data-testid="room-timer"
                    className={`text-center font-semibold ${secondsLeft <= 5 ? 'text-red-700' : 'text-ink'}`}
                  >
                    {t(timer.chips > 0 ? 'rooms.table.timeChipOn' : 'rooms.table.timeLeft', {
                      name: timerName,
                      s: secondsLeft,
                    })}
                  </p>
                  {!compact && timeChip}
                </div>
              )}

              {runs && view?.status === 'choosing' && room.status === 'running' && (
                <RunChoice
                  view={view}
                  mySeat={mySeat}
                  picks={runs.picks}
                  secondsLeft={Math.max(0, Math.ceil((runs.deadline - now) / 1000))}
                  onPick={pickRuns}
                />
              )}

              {myTurn && view.legal && (
                <div
                  className="mt-4 flex justify-end phone:fixed phone:inset-x-0 phone:bottom-[calc(3.6rem+env(safe-area-inset-bottom))] phone:z-20 phone:mt-0 phone:block phone:bg-panel/95 phone:p-2 phone:shadow-[0_-4px_12px_rgb(0_0_0/0.08)] phone:backdrop-blur short:bottom-2 short:left-auto short:right-2 short:w-72 short:rounded-2xl"
                  data-testid="action-area"
                >
                  {/* On a phone the table's own timer can be under these fixed buttons. */}
                  {compact && timeChip && (
                    <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                      <span
                        aria-hidden="true"
                        className={`font-semibold ${secondsLeft <= 5 ? 'text-red-700' : 'text-ink'}`}
                      >
                        {t('rooms.runs.timeLeft', { s: secondsLeft })}
                      </span>
                      {timeChip}
                    </div>
                  )}
                  <ActionBar
                    key={`${view.actions.length}`}
                    view={view}
                    legal={view.legal}
                    onAct={act}
                  />
                </div>
              )}

              {mySeat === null && room.status !== 'ended' && (
                <section className={`${section} mt-4`} aria-labelledby="pick-seat">
                  <h2 id="pick-seat" className="mb-2 text-sm font-semibold text-ink">
                    {t('rooms.table.pickSeat')}
                  </h2>
                  <div className="flex flex-wrap gap-2" data-testid="pick-seat">
                    {free.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={quiet}
                        onClick={() => send({ t: 'sit', seat: s })}
                      >
                        {t('rooms.table.sitHere', { n: s + 1 })}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {mine && mySeat !== null && room.status !== 'ended' && (
                <RebuyPicker
                  room={room}
                  mine={mine}
                  bigBlind={room.settings.bigBlind}
                  onRebuy={(buyIns) => send({ t: 'rebuy', buyIns })}
                />
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {mine && mySeat !== null && mine.status !== 'sittingOut' && (
                  <button type="button" className={quiet} onClick={() => send({ t: 'sitOut' })}>
                    {t('rooms.table.sitOut')}
                  </button>
                )}
                {mine && mySeat !== null && mine.status === 'sittingOut' && mine.stack > 0 && (
                  <button type="button" className={quiet} onClick={() => send({ t: 'back' })}>
                    {t('rooms.table.back')}
                  </button>
                )}
                <button type="button" className={quiet} onClick={leave}>
                  {t('rooms.table.leave')}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">{t('rooms.table.show')}</span>
                {(['chips', 'bb'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={display === d}
                    className={chip(display === d)}
                    onClick={() => chooseDisplay(d)}
                  >
                    {t(d === 'chips' ? 'setup.displayChips' : 'setup.displayBb')}
                  </button>
                ))}
              </div>

              <div
                className="mt-3 flex flex-wrap gap-1"
                role="group"
                aria-label={t('rooms.table.emoji')}
              >
                {EMOJI.map((e) => (
                  <button
                    key={e.code}
                    type="button"
                    aria-label={e.code}
                    className="min-h-11 min-w-11 rounded-xl bg-panel text-xl ring-1 ring-line hover:bg-accent-soft"
                    onClick={() => send({ t: 'emoji', code: e.code })}
                  >
                    {e.glyph}
                  </button>
                ))}
              </div>
            </div>

            <PanelTabs
              className="xl:w-88"
              panels={[
                ...(compact ? [] : [chatPanel]),
                ...(isHost
                  ? [{ id: 'host', labelKey: 'table.tabs.host', node: <HostPanel key="host" /> }]
                  : []),
                {
                  id: 'players',
                  labelKey: 'table.tabs.players',
                  node: (
                    <section key="players" className={section} aria-labelledby="room-players">
                      <h2 id="room-players" className="mb-2 text-sm font-semibold text-ink">
                        {t('rooms.table.players')}
                      </h2>
                      <ul className="space-y-1 text-sm" data-testid="room-players">
                        {players.map((p) => (
                          <li key={p.playerId} className="flex flex-wrap gap-2 text-ink">
                            <span className="font-semibold">{p.nickname}</span>
                            {p.status === 'sittingOut' && p.seat !== null && (
                              <span className="text-muted">{t('rooms.table.sittingOut')}</span>
                            )}
                            {p.status === 'waitingForBigBlind' && (
                              <span className="text-muted">{t('rooms.table.waitingBb')}</span>
                            )}
                            {!p.connected && (
                              <span className="text-red-700">{t('rooms.table.away')}</span>
                            )}
                            {p.seat !== null && room.settings.timeChips > 0 && (
                              <span className="text-muted">
                                {t('rooms.table.timeChipsLeft', { n: p.timeChipsLeft })}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ),
                },
                ...(compact ? [chatPanel] : []),
                {
                  id: 'chips',
                  labelKey: 'table.tabs.chips',
                  node: (
                    <section key="chips" className={section} aria-labelledby="room-ledger">
                      <h2 id="room-ledger" className="mb-2 text-sm font-semibold text-ink">
                        {t('rooms.ledger.title')}
                      </h2>
                      <Ledger
                        rows={ledger}
                        bigBlind={view?.bigBlind ?? room.settings.bigBlind}
                        display={display}
                        me={me}
                        testId="room-ledger"
                      />
                      <p className="mt-2 text-xs text-muted">{t('rooms.ledger.note')}</p>
                    </section>
                  ),
                },
                ...(logHand
                  ? [
                      {
                        id: 'log',
                        labelKey: 'table.tabs.log',
                        node: <HandLog key="log" hand={logHand} />,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </AmountDisplayContext.Provider>
      </SeatNamesContext.Provider>
    </HeroSeatContext.Provider>
  );
}
