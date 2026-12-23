import defaults from '../../../data/rooms/defaults.json';

export type RebuyRule = 'off' | 'hostApproval' | 'auto';
export type RoomJoinRule = 'waitForBigBlind' | 'postBigBlind';

/** A room's settings (docs/SPEC.md data model). Amounts are integer chips. */
export interface RoomSettings {
  tableSize: number;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  actionTimerSec: number;
  timeBankSec: number;
  rebuy: RebuyRule;
  joinRule: RoomJoinRule;
  idleCloseMin: number;
  historyDays: number;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = defaults.defaults as RoomSettings;
export const ROOM_LIMITS = defaults.limits;
/** Seconds all-in players have to agree how many times to run the board. */
export const RUN_CHOICE_SEC = defaults.runChoiceSec;

export type SettingsProblem =
  | 'tableSize'
  | 'blinds'
  | 'startingStack'
  | 'actionTimerSec'
  | 'timeBankSec'
  | 'rebuy'
  | 'joinRule'
  | 'idleCloseMin'
  | 'historyDays';

const int = (v: unknown, [lo, hi]: number[]): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo! && v <= hi!;

/** Check settings from a browser. Missing fields take the defaults; anything out of range is refused. */
export function checkSettings(
  raw: unknown,
): { ok: true; settings: RoomSettings } | { ok: false; problem: SettingsProblem } {
  if (raw === null || typeof raw !== 'object') return { ok: false, problem: 'tableSize' };
  const s = { ...DEFAULT_ROOM_SETTINGS, ...(raw as Partial<RoomSettings>) };
  const L = ROOM_LIMITS;
  if (!int(s.tableSize, L.tableSize)) return { ok: false, problem: 'tableSize' };
  if (!int(s.bigBlind, L.bigBlind) || !int(s.smallBlind, [1, s.bigBlind]))
    return { ok: false, problem: 'blinds' };
  const [lo, hi] = L.startingStackBb as [number, number];
  if (!int(s.startingStack, [lo * s.bigBlind, hi * s.bigBlind]))
    return { ok: false, problem: 'startingStack' };
  if (!int(s.actionTimerSec, L.actionTimerSec)) return { ok: false, problem: 'actionTimerSec' };
  if (!int(s.timeBankSec, L.timeBankSec)) return { ok: false, problem: 'timeBankSec' };
  if (!['off', 'hostApproval', 'auto'].includes(s.rebuy)) return { ok: false, problem: 'rebuy' };
  if (!['waitForBigBlind', 'postBigBlind'].includes(s.joinRule))
    return { ok: false, problem: 'joinRule' };
  if (!int(s.idleCloseMin, L.idleCloseMin)) return { ok: false, problem: 'idleCloseMin' };
  if (!int(s.historyDays, L.historyDays)) return { ok: false, problem: 'historyDays' };
  const settings: RoomSettings = {
    tableSize: s.tableSize,
    smallBlind: s.smallBlind,
    bigBlind: s.bigBlind,
    startingStack: s.startingStack,
    actionTimerSec: s.actionTimerSec,
    timeBankSec: s.timeBankSec,
    rebuy: s.rebuy,
    joinRule: s.joinRule,
    idleCloseMin: s.idleCloseMin,
    historyDays: s.historyDays,
  };
  return { ok: true, settings };
}
