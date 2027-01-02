import { runPostflopJob, type PostflopJob } from '../drills/postflopRunner';

self.onmessage = (e: MessageEvent<{ id: number; job: PostflopJob }>) => {
  try {
    self.postMessage({ id: e.data.id, result: runPostflopJob(e.data.job) });
  } catch (err) {
    self.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
