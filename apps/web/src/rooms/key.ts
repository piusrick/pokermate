/** This browser's private room key: random, kept on the device, never shown. The server keeps only a hash. */
const KEY_STORAGE = 'pokermate.roomKey';
const ACTIVE_STORAGE = 'pokermate.activeRoom';
const HOSTED_STORAGE = 'pokermate.hostedRooms';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function roomKey(): string {
  const saved = storage()?.getItem(KEY_STORAGE);
  if (saved && /^[A-Za-z0-9_-]{32,64}$/.test(saved)) return saved;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  storage()?.setItem(KEY_STORAGE, key);
  return key;
}

/** The room this browser is in, so a reload goes straight back to it. */
export function activeRoom(): string | null {
  return storage()?.getItem(ACTIVE_STORAGE) ?? null;
}

export function setActiveRoom(code: string | null): void {
  if (code) storage()?.setItem(ACTIVE_STORAGE, code);
  else storage()?.removeItem(ACTIVE_STORAGE);
}

export interface HostedRoom {
  code: string;
  createdAt: string;
}

/** Rooms I created, newest first (for the lobby list). */
export function hostedRooms(): HostedRoom[] {
  try {
    const list = JSON.parse(storage()?.getItem(HOSTED_STORAGE) ?? '[]') as HostedRoom[];
    return Array.isArray(list) ? list.slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function addHostedRoom(code: string, createdAt: string): void {
  const list = [{ code, createdAt }, ...hostedRooms().filter((r) => r.code !== code)].slice(0, 10);
  storage()?.setItem(HOSTED_STORAGE, JSON.stringify(list));
}

export function forgetHostedRoom(code: string): void {
  storage()?.setItem(HOSTED_STORAGE, JSON.stringify(hostedRooms().filter((r) => r.code !== code)));
}
