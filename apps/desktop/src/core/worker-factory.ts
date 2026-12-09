import type { WorkerFactory, WorkerLike } from "./jobs";

/**
 * Real Web Workers, one module file per job type. `new URL(…, import.meta.url)`
 * lets Vite bundle each worker as a same-origin file (allowed by `script-src 'self'`).
 */
export const browserWorkerFactory: WorkerFactory = (type) => {
  switch (type) {
    case "walk-forward":
      return new Worker(new URL("../workers/walkforward.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
    default:
      throw new Error(`No background worker for job type "${type}"`);
  }
};
