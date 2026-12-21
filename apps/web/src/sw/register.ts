import { registerSW } from 'virtual:pwa-register';
import { useUpdate } from './update';

/** Register the offline service worker; a new version shows the "Update available" note. */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  const update = registerSW({
    onNeedRefresh() {
      useUpdate.getState().set({ needRefresh: true, reload: () => void update(true) });
    },
  });
}
