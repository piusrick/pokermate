import { create } from 'zustand';

/** "Update available" state, set by the service worker registration in main.tsx. */
interface UpdateState {
  needRefresh: boolean;
  /** Activates the waiting service worker and reloads into the new version. */
  reload: () => void;
  set: (patch: Partial<Omit<UpdateState, 'set'>>) => void;
}

export const useUpdate = create<UpdateState>()((set) => ({
  needRefresh: false,
  reload: () => globalThis.location?.reload(),
  set: (patch) => set(patch),
}));
