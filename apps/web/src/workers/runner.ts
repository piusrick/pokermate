/** Runs jobs one after another, away from the screen. */
export interface JobRunner<Job, Result> {
  run(job: Job): Promise<Result>;
  stop(): void;
}

interface Reply<Result> {
  id: number;
  result?: Result;
  error?: string;
}

/** Runs jobs in a Web Worker; on the main thread where there is none (tests). */
export function jobRunner<Job, Result>(
  makeWorker: () => Worker,
  inline: (job: Job) => Result,
): JobRunner<Job, Result> {
  if (typeof Worker === 'undefined')
    return { run: (job) => Promise.resolve(inline(job)), stop: () => undefined };
  const worker = makeWorker();
  let nextId = 1;
  const waiting = new Map<number, { resolve: (r: Result) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<Reply<Result>>) => {
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.error !== undefined) w.reject(new Error(e.data.error));
    else w.resolve(e.data.result as Result);
  };
  worker.onerror = () => {
    for (const w of waiting.values()) w.reject(new Error('The background worker failed'));
    waiting.clear();
  };
  return {
    run: (job) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, job });
      }),
    stop: () => worker.terminate(),
  };
}

/** The worker's side: answer each job with its result or the error text. */
export function answerJobs<Job, Result>(work: (job: Job) => Result): void {
  self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
    try {
      self.postMessage({ id: e.data.id, result: work(e.data.job) });
    } catch (err) {
      self.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
    }
  };
}
