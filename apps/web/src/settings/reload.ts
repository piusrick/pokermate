import { useCoachSettings } from '../coach/settings';
import { resetRangePacks, useRangePacks } from '../drills/packs';
import { useGame } from '../game/store';
import { useSettings } from './store';

/** After a restore or reset, read every in-memory store again from the database. */
export async function reloadAllStores(): Promise<void> {
  useGame.getState().reset();
  resetRangePacks();
  await Promise.all([
    useRangePacks.getState().load(),
    useCoachSettings.getState().load(),
    useSettings.getState().load(),
  ]);
}
