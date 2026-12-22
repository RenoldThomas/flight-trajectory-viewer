import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { handleParseRequest, type ParseRequest, type ParseResponse } from './parseProtocol.ts';
import { ParseWorkerClient } from './parseWorkerClient.ts';

const CSV = [
  '# name: Worker flight',
  '# epoch: 2026-06-01T15:00:00Z',
  '# height_reference: WGS84_ELLIPSOID',
  't_s,lat_deg,lon_deg,alt_ft',
  '0,40,-80,1000',
  '1,40.0001,-80,1100',
].join('\n');
const csvFile = (name = 'flight.csv', text = CSV) => new File([text], name);

/**
 * A Worker stand-in that runs the real request handler on the same thread, but only when the
 * test says so, which lets tests deliver replies out of order.
 */
class FakeWorker extends EventTarget {
  readonly requests: ParseRequest[] = [];
  terminated = false;
  postMessage(request: ParseRequest): void {
    this.requests.push(request);
  }
  terminate(): void {
    this.terminated = true;
  }
  async reply(index: number): Promise<void> {
    const request = this.requests[index];
    if (!request) throw new Error(`no request ${String(index)}`);
    const { response } = await handleParseRequest(request);
    this.dispatchEvent(new MessageEvent<ParseResponse>('message', { data: response }));
  }
}

function setup() {
  const worker = new FakeWorker();
  const client = new ParseWorkerClient(() => worker as unknown as Worker);
  return { worker, client };
}

describe('handleParseRequest', () => {
  it('packs the samples and lists the buffer for transfer', async () => {
    const { response, transfer } = await handleParseRequest({ id: 7, file: csvFile() });
    expect(response.id).toBe(7);
    if (!response.ok) throw new Error(response.errors.join('\n'));
    expect(transfer).toEqual([response.trajectory.samples.buffer]);
    expect(response.trajectory.metadata.name).toBe('Worker flight');
  });

  it('returns parse errors without transferring anything', async () => {
    const { response, transfer } = await handleParseRequest({ id: 1, file: csvFile('x.txt') });
    expect(response).toEqual({ id: 1, ok: false, errors: ['"x.txt" is not a .csv or .json file'] });
    expect(transfer).toEqual([]);
  });
});

describe('ParseWorkerClient', () => {
  it('matches replies to requests even when they arrive out of order', async () => {
    const { worker, client } = setup();
    const first = client.parse(csvFile('first.csv'));
    const second = client.parse(csvFile('second.csv', CSV.replace('Worker flight', 'Second')));
    await worker.reply(1);
    await worker.reply(0);
    const [a, b] = await Promise.all([first, second]);
    expect(a.ok && a.trajectory.name).toBe('Worker flight');
    expect(b.ok && b.trajectory.name).toBe('Second');
    expect(a.ok && a.trajectory.samples[1]?.alt).toBeCloseTo(1100 * 0.3048, 9);
  });

  it('reuses one worker for every file', () => {
    const { worker, client } = setup();
    void client.parse(csvFile());
    void client.parse(csvFile());
    expect(worker.requests.map((r) => r.id)).toEqual([1, 2]);
  });

  it('parses on the main thread when the worker fails to load', async () => {
    const { worker, client } = setup();
    const result = client.parse(csvFile());
    worker.dispatchEvent(new Event('error'));
    expect(worker.terminated).toBe(true);
    expect((await result).ok).toBe(true);
    // Later files skip the broken worker.
    expect((await client.parse(csvFile())).ok).toBe(true);
    expect(worker.requests).toHaveLength(1);
  });

  it('parses on the main thread when Worker is unavailable', async () => {
    const result = await new ParseWorkerClient(undefined).parse(csvFile());
    expect(result.ok && result.trajectory).toMatchObject({ name: 'Worker flight' });
    expect(result.ok && result.trajectory.samples).toHaveLength(
      makeTrajectory().samples.length - 1,
    );
  });
  it('parses on the main thread when the worker cannot be constructed', async () => {
    let calls = 0;
    const client = new ParseWorkerClient(() => {
      calls += 1;
      throw new Error('blocked by policy');
    });
    expect((await client.parse(csvFile())).ok).toBe(true);
    expect((await client.parse(csvFile())).ok).toBe(true);
    expect(calls).toBe(1);
  });

  it('passes parse errors through and ignores replies it did not ask for', async () => {
    const { worker, client } = setup();
    const result = client.parse(csvFile('bad.csv', 't_s,lat_deg\n0,40'));
    worker.dispatchEvent(
      new MessageEvent<ParseResponse>('message', {
        data: { id: 99, ok: false, errors: ['stray'] },
      }),
    );
    await worker.reply(0);
    const settled = await result;
    expect(settled.ok).toBe(false);
    expect(!settled.ok && settled.errors).not.toContain('stray');
  });
});

describe('ParseWorkerClient default factory', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts a module worker from the bundled script when Worker exists', () => {
    const started: { url: string; options: WorkerOptions | undefined }[] = [];
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor(url: URL, options?: WorkerOptions) {
          super();
          started.push({ url: url.href, options });
        }
      },
    );
    void new ParseWorkerClient().parse(csvFile());
    expect(started).toHaveLength(1);
    expect(started[0]?.url).toMatch(/\/parse\.worker\.ts\b/);
    expect(started[0]?.options).toEqual({ type: 'module' });
  });
});
