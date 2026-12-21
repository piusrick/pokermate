import { runJob, type CalcJob } from '../drills/equityCalc';

/** The equity calculator runs here so the screen never freezes; the page terminates it to cancel. */
self.onmessage = (e: MessageEvent<CalcJob>) => {
  for (const message of runJob(e.data)) self.postMessage(message);
};
