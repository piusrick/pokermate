import { create } from 'zustand';
import type { RangePack } from '@pokermate/trainer';
import starter from '../../../../data/ranges/starter-6max-100bb.json';
import { db, SCHEMA_VERSION, type RangePackRecord } from '../db/database';
import { loadLanguage } from '../language';

/** The built-in starter pack. An edited copy with the same id, kept in the database, replaces it. */
export const STARTER_PACK = starter as unknown as RangePack;

interface RangePacks {
  /** The starter pack (or the owner's edited copy) first, then imported and owner packs. */
  packs: RangePack[];
  /** The pack the coach and the equity drill use. */
  active: RangePack;
  activeId: string;
  loaded: boolean;
  load: () => Promise<void>;
  /** Save a pack (edited or imported); it replaces any pack with the same id. */
  save: (pack: RangePack) => Promise<void>;
  remove: (id: string) => Promise<void>;
  setActive: (id: string) => Promise<void>;
}

const strip = ({ updatedAt: _u, ...p }: RangePackRecord): RangePack => {
  void _u;
  return p;
};

function arrange(stored: RangePack[], activeId: string) {
  const packs = stored.some((p) => p.id === STARTER_PACK.id)
    ? [...stored]
    : [STARTER_PACK, ...stored];
  packs.sort((a, b) =>
    a.id === STARTER_PACK.id ? -1 : b.id === STARTER_PACK.id ? 1 : a.name.localeCompare(b.name),
  );
  const active = packs.find((p) => p.id === activeId) ?? packs[0]!;
  return { packs, active, activeId: active.id };
}

async function storeActiveId(id: string) {
  const d = db();
  await d.transaction('rw', d.settings, async () => {
    const s = await d.settings.get('settings');
    await d.settings.put({
      ...(s ?? { id: 'settings', schemaVersion: SCHEMA_VERSION, language: loadLanguage() }),
      coachPackId: id,
    });
  });
}

/** Bumped by every change, so a slow load cannot overwrite an edit made while it ran. */
let changes = 0;

/** Range packs on this device, and which one the coach uses. */
export const useRangePacks = create<RangePacks>()((set, get) => ({
  packs: [STARTER_PACK],
  active: STARTER_PACK,
  activeId: STARTER_PACK.id,
  loaded: false,
  async load() {
    const at = changes;
    try {
      const d = db();
      const [stored, settings] = await Promise.all([
        d.ranges.toArray(),
        d.settings.get('settings'),
      ]);
      if (at !== changes) {
        set({ loaded: true });
        return;
      }
      set({
        ...arrange(stored.map(strip), settings?.coachPackId ?? STARTER_PACK.id),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },
  async save(pack) {
    changes++;
    const others = get().packs.filter((p) => p.id !== pack.id && p !== STARTER_PACK);
    set(arrange([...others, pack], get().activeId));
    await db().ranges.put({ ...pack, updatedAt: new Date().toISOString() });
  },
  async remove(id) {
    changes++;
    const others = get().packs.filter((p) => p.id !== id && p !== STARTER_PACK);
    set(arrange(others, get().activeId === id ? STARTER_PACK.id : get().activeId));
    await db().ranges.delete(id);
    if (get().activeId !== id) await storeActiveId(get().activeId);
  },
  async setActive(id) {
    changes++;
    set(
      arrange(
        get().packs.filter((p) => p !== STARTER_PACK),
        id,
      ),
    );
    await storeActiveId(id);
  },
}));

/** Back to the built-in starter pack only (tests start each case from here). */
export function resetRangePacks(): void {
  useRangePacks.setState({
    packs: [STARTER_PACK],
    active: STARTER_PACK,
    activeId: STARTER_PACK.id,
    loaded: false,
  });
}
