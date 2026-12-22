import { describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { PACKED_STRIDE, packTrajectory, unpackTrajectory } from './packed.ts';

describe('packed trajectories', () => {
  it('round-trips samples with velocity exactly', () => {
    const trajectory = makeTrajectory();
    const packed = packTrajectory(trajectory);
    expect(packed.samples).toHaveLength(trajectory.samples.length * PACKED_STRIDE);
    expect(unpackTrajectory(packed)).toEqual(trajectory);
  });

  it('round-trips samples without velocity', () => {
    const base = makeTrajectory();
    const trajectory = {
      ...base,
      samples: base.samples.map(({ t, lat, lon, alt }) => ({ t, lat, lon, alt })),
    };
    expect(unpackTrajectory(packTrajectory(trajectory))).toEqual(trajectory);
  });

  it('survives a transfer through postMessage', async () => {
    const trajectory = makeTrajectory();
    const packed = packTrajectory(trajectory);
    const { port1, port2 } = new MessageChannel();
    const received = new Promise<unknown>((resolve) => {
      port2.onmessage = (event) => {
        resolve(event.data);
      };
    });
    port1.postMessage(packed, [packed.samples.buffer]);
    expect(packed.samples.byteLength).toBe(0); // detached: ownership moved, nothing copied
    expect(unpackTrajectory((await received) as typeof packed)).toEqual(trajectory);
    port1.close();
    port2.close();
  });
});
