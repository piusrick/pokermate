import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  checkSettings,
  DEFAULT_ROOM_SETTINGS,
  type RebuyRule,
  type RoomJoinRule,
  type RoomSettings,
} from '@pokermate/protocol';
import { cleanNickname } from '@pokermate/shared';
import { useSettings } from '../settings/store';
import { chip, input, primary, section } from '../settings/ui';

const PROBLEM_FIELD: Record<string, string> = {
  tableSize: 'rooms.create.tableSize',
  blinds: 'rooms.create.bigBlind',
  startingStack: 'rooms.create.stack',
  actionTimerSec: 'rooms.create.timer',
  timeBankSec: 'rooms.create.timeBank',
  rebuy: 'rooms.create.rebuy',
  joinRule: 'rooms.create.joinRule',
  idleCloseMin: 'rooms.create.idle',
  historyDays: 'rooms.create.historyDays',
};

/** The host's form: table size, blinds, stack, timers, rebuys, joining, idle close, history days, password. */
export function CreateRoom({
  onCreate,
}: {
  onCreate: (nickname: string, settings: RoomSettings, password?: string) => void;
}) {
  const { t } = useTranslation();
  const saved = useSettings((s) => s.nickname);
  const [nickname, setNickname] = useState(saved);
  const [s, setS] = useState<RoomSettings>(DEFAULT_ROOM_SETTINGS);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const num = (key: keyof RoomSettings) => ({
    value: String(s[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setS({ ...s, [key]: Math.round(Number(e.target.value) || 0) }),
  });
  const name = cleanNickname(nickname);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = checkSettings(s);
    if (!checked.ok) return setProblem(PROBLEM_FIELD[checked.problem]!);
    setProblem(null);
    if (name) onCreate(name, checked.settings, password || undefined);
  };

  const field = (label: string, key: keyof RoomSettings, min: number, max?: number) => (
    <label className="flex flex-col gap-1 text-sm font-medium text-ink">
      {t(label)}
      <input type="number" min={min} max={max} className={input} {...num(key)} />
    </label>
  );

  return (
    <form className={section} onSubmit={submit} aria-labelledby="create-title">
      <h2 id="create-title" className="mb-4 text-lg font-semibold text-ink">
        {t('rooms.create.title')}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink sm:col-span-2">
          {t('rooms.create.nickname')}
          <input
            className={input}
            value={nickname}
            maxLength={40}
            onChange={(e) => setNickname(e.target.value)}
            autoComplete="nickname"
          />
        </label>
        {field('rooms.create.tableSize', 'tableSize', 2, 10)}
        {field('rooms.create.stack', 'startingStack', 1)}
        {field('rooms.create.smallBlind', 'smallBlind', 1)}
        {field('rooms.create.bigBlind', 'bigBlind', 2)}
        {field('rooms.create.timer', 'actionTimerSec', 10, 120)}
        {field('rooms.create.timeBank', 'timeBankSec', 0, 300)}
        {field('rooms.create.idle', 'idleCloseMin', 15, 1440)}
        {field('rooms.create.historyDays', 'historyDays', 30, 90)}
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium text-ink">{t('rooms.create.rebuy')}</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['off', 'rebuyOff'],
              ['hostApproval', 'rebuyHost'],
              ['auto', 'rebuyAuto'],
            ] as [RebuyRule, string][]
          ).map(([v, key]) => (
            <button
              key={v}
              type="button"
              aria-pressed={s.rebuy === v}
              className={chip(s.rebuy === v)}
              onClick={() => setS({ ...s, rebuy: v })}
            >
              {t(`rooms.create.${key}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium text-ink">{t('rooms.create.joinRule')}</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['waitForBigBlind', 'joinWait'],
              ['postBigBlind', 'joinPost'],
            ] as [RoomJoinRule, string][]
          ).map(([v, key]) => (
            <button
              key={v}
              type="button"
              aria-pressed={s.joinRule === v}
              className={chip(s.joinRule === v)}
              onClick={() => setS({ ...s, joinRule: v })}
            >
              {t(`rooms.create.${key}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="mt-4 flex flex-col gap-1 text-sm font-medium text-ink">
        {t('rooms.create.password')}
        <input
          type="password"
          className={input}
          value={password}
          maxLength={64}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
        <span className="text-xs font-normal text-muted">{t('rooms.create.passwordHint')}</span>
      </label>
      {problem && (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
          {t('rooms.create.problem', { field: t(problem) })}
        </p>
      )}
      <button type="submit" className={`${primary} mt-5`} disabled={!name}>
        {t('rooms.create.submit')}
      </button>
    </form>
  );
}
