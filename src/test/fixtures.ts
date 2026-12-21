import type { Trajectory } from '../trajectory/model.ts';

/** A short, valid trajectory: 10 s climbing north-east from (40 N, 80 W). */
export function makeTrajectory(overrides: Partial<Trajectory> = {}): Trajectory {
  return {
    name: 'Fixture flight',
    vehicle: 'glider',
    epoch: '2026-06-01T15:00:00Z',
    heightReference: 'WGS84_ELLIPSOID',
    samples: [
      { t: 0, lat: 40, lon: -80, alt: 1000, velEnu: { e: 10, n: 10, u: 5 } },
      { t: 5, lat: 40.0005, lon: -79.9994, alt: 1025, velEnu: { e: 10, n: 10, u: 5 } },
      { t: 10, lat: 40.001, lon: -79.9988, alt: 1050, velEnu: { e: 10, n: 10, u: 5 } },
    ],
    ...overrides,
  };
}
