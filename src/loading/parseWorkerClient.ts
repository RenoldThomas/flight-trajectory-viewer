import { unpackTrajectory } from '../trajectory/packed.ts';
import type { ParseResult } from '../trajectory/parse.ts';
import type { ParseRequest, ParseResponse } from './parseProtocol.ts';
import { readTrajectoryFile } from './readFile.ts';

export type WorkerFactory = () => Worker;

/** Vite bundles the worker because the URL is written literally inside `new Worker(...)`. */
const browserWorker: WorkerFactory = () =>
  new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });

interface Pending {
  file: File;
  resolve: (result: ParseResult) => void;
}

/**
 * Sends files to the parse worker and matches replies to requests by id. Without Worker support
 * (jsdom in tests), or after the worker fails to start, files are parsed on the main thread.
 */
export class ParseWorkerClient {
  private readonly factory: WorkerFactory | undefined;
  private worker: Worker | undefined;
  private broken = false;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  constructor(
    factory: WorkerFactory | undefined = typeof Worker === 'undefined' ? undefined : browserWorker,
  ) {
    this.factory = factory;
  }

  parse(file: File): Promise<ParseResult> {
    const worker = this.ensureWorker();
    if (!worker) return readTrajectoryFile(file);
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, { file, resolve });
      worker.postMessage({ id, file } satisfies ParseRequest);
    });
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = undefined;
  }

  private ensureWorker(): Worker | undefined {
    if (this.worker || this.broken || !this.factory) return this.worker;
    try {
      const worker = this.factory();
      worker.addEventListener('message', (event: MessageEvent<ParseResponse>) => {
        this.settle(event.data);
      });
      worker.addEventListener('error', () => {
        this.fallBackToMainThread();
      });
      this.worker = worker;
    } catch {
      this.broken = true;
    }
    return this.worker;
  }

  private settle(response: ParseResponse): void {
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    pending.resolve(
      response.ok
        ? {
            ok: true,
            trajectory: unpackTrajectory(response.trajectory),
            warnings: response.warnings,
          }
        : { ok: false, errors: response.errors },
    );
  }

  /** The worker script failed (e.g. it could not load): finish its queue here instead. */
  private fallBackToMainThread(): void {
    this.broken = true;
    this.terminate();
    const queued = [...this.pending.values()];
    this.pending.clear();
    for (const { file, resolve } of queued) void readTrajectoryFile(file).then(resolve);
  }
}
