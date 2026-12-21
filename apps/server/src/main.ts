import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './server';
import { RoomStore } from './store';

/** Start the room server (Docker runs this). Settings come from environment variables. */
const dataDir = process.env.DATA_DIR ?? './data';
mkdirSync(join(dataDir, 'backups'), { recursive: true });
const store = new RoomStore(join(dataDir, 'rooms.sqlite'));
const server = await startServer({
  store,
  port: Number(process.env.PORT ?? 8080),
  host: process.env.HOST ?? '0.0.0.0',
  trustProxy: process.env.TRUST_PROXY === '1',
  // Pause between hands; only the end-to-end tests shorten it.
  ...(process.env.BETWEEN_HANDS_MS ? { betweenHandsMs: Number(process.env.BETWEEN_HANDS_MS) } : {}),
});
console.log(`PokerMate room server listening on port ${server.port}`);

const DAY_MS = 24 * 60 * 60 * 1000;
/** Daily: delete old room hands, and back up the database (kept 7 days, one file per weekday). */
async function daily(): Promise<void> {
  const deleted = store.cleanUp(Date.now());
  const day = new Date().getUTCDay();
  await store.backup(join(dataDir, 'backups', `rooms-${day}.sqlite`));
  console.log(`Daily clean-up: ${deleted} old room hands deleted; backup ${day} written`);
}
void daily();
setInterval(() => void daily(), DAY_MS);

const stop = async () => {
  await server.close();
  store.close();
  process.exit(0);
};
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
