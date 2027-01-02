import { db, SCHEMA_VERSION, type PokerMateDB } from '../db/database';

/** Every table, in the order they are written back. */
export const BACKUP_TABLES = [
  'settings',
  'sessions',
  'hands',
  'current',
  'ranges',
  'drillAttempts',
  'reviewQueue',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

export const BACKUP_FORMAT = 'pokermate-backup';
/** The first database version that wrote backups; older files cannot exist. */
const FIRST_BACKUP_VERSION = 4;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<BackupTable, Record<string, unknown>[]>;
}

/** Why a file was refused; each has a message in locales (settings.backup.errors.*). */
export type BackupError =
  'notJson' | 'wrongFormat' | 'newerVersion' | 'olderVersion' | 'badTable' | 'badRow';

export type BackupCheck =
  { ok: true; backup: Backup } | { ok: false; reason: BackupError; detail?: string };

/** Read everything on this device into one object (Settings > Back up). */
export async function exportBackup(
  now: () => string = () => new Date().toISOString(),
): Promise<Backup> {
  const d = db();
  const tables = {} as Backup['tables'];
  await d.transaction(
    'r',
    BACKUP_TABLES.map((t) => d.table(t)),
    async () => {
      for (const t of BACKUP_TABLES)
        tables[t] = (await d.table(t).toArray()) as Record<string, unknown>[];
    },
  );
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: now(), tables };
}

export function backupFileName(at: string): string {
  return `pokermate-backup-${at.slice(0, 10)}.json`;
}

const isRow = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' &&
  x !== null &&
  !Array.isArray(x) &&
  typeof (x as { id?: unknown }).id === 'string';

/** The fields a row needs before it is safe to write back (beyond a string id). */
const REQUIRED: Partial<Record<BackupTable, string[]>> = {
  sessions: ['startedAt', 'setup'],
  hands: ['sessionId', 'startedAt', 'actions'],
  drillAttempts: ['drill', 'at', 'result'],
  reviewQueue: ['dueAt', 'drill'],
  ranges: ['charts'],
};

/** Check a backup file's text before anything is written. */
export function checkBackup(text: string): BackupCheck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'notJson' };
  }
  if (
    typeof raw !== 'object' ||
    raw === null ||
    (raw as { format?: unknown }).format !== BACKUP_FORMAT
  ) {
    return { ok: false, reason: 'wrongFormat' };
  }
  const b = raw as Partial<Backup>;
  const v = b.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v)) return { ok: false, reason: 'wrongFormat' };
  if (v > SCHEMA_VERSION) return { ok: false, reason: 'newerVersion', detail: String(v) };
  if (v < FIRST_BACKUP_VERSION) return { ok: false, reason: 'olderVersion', detail: String(v) };
  if (typeof b.tables !== 'object' || b.tables === null)
    return { ok: false, reason: 'wrongFormat' };
  for (const t of BACKUP_TABLES) {
    const rows = (b.tables as Record<string, unknown>)[t];
    if (!Array.isArray(rows)) return { ok: false, reason: 'badTable', detail: t };
    for (const [i, row] of rows.entries()) {
      if (!isRow(row) || (REQUIRED[t] ?? []).some((f) => !(f in row))) {
        return { ok: false, reason: 'badRow', detail: `${t} ${i + 1}` };
      }
    }
  }
  return { ok: true, backup: b as Backup };
}

/** Rebuilt from the hands when needed, so it is cleared with them but never written to a backup. */
const CACHE_TABLE = 'handReviews';

/** Replace everything on this device with a checked backup, in one transaction. */
export async function importBackup(backup: Backup, d: PokerMateDB = db()): Promise<void> {
  await d.transaction(
    'rw',
    [...BACKUP_TABLES, CACHE_TABLE].map((t) => d.table(t)),
    async () => {
      await d.table(CACHE_TABLE).clear();
      for (const t of BACKUP_TABLES) {
        await d.table(t).clear();
        await d.table(t).bulkPut(backup.tables[t]);
      }
    },
  );
}

/** The words the player must type to reset (Settings > Reset all data). */
export const RESET_WORD = 'RESET';

export function resetConfirmed(typed: string): boolean {
  return typed.trim().toUpperCase() === RESET_WORD;
}

/** Delete everything on this device. Refuses unless the typed confirmation matches. */
export async function resetAllData(typed: string, d: PokerMateDB = db()): Promise<boolean> {
  if (!resetConfirmed(typed)) return false;
  await d.transaction(
    'rw',
    [...BACKUP_TABLES, CACHE_TABLE].map((t) => d.table(t)),
    async () => {
      await d.table(CACHE_TABLE).clear();
      for (const t of BACKUP_TABLES) await d.table(t).clear();
    },
  );
  return true;
}
