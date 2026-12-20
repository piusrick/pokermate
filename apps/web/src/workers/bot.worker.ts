import { decideNow, type BotRequest } from '../game/botRunner';

self.onmessage = (e: MessageEvent<{ id: number; request: BotRequest }>) => {
  try {
    self.postMessage({ id: e.data.id, action: decideNow(e.data.request) });
  } catch (err) {
    self.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
