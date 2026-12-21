import type { Trajectory, TrajectoryMetadata, TrajectorySample } from './model.ts';

/**
 * A trajectory with its samples in one Float64Array, so a Web Worker can hand it to the main
 * thread by transferring the buffer instead of structured-cloning a million small objects.
 */
export interface PackedTrajectory {
  metadata: TrajectoryMetadata;
  /** PACKED_STRIDE values per sample: t, lat, lon, alt, ve, vn, vu (velocity NaN if absent). */
  samples: Float64Array;
}

export const PACKED_STRIDE = 7;

export function packTrajectory({ samples, ...metadata }: Trajectory): PackedTrajectory {
  const packed = new Float64Array(samples.length * PACKED_STRIDE);
  samples.forEach((sample, i) => {
    const o = i * PACKED_STRIDE;
    const v = sample.velEnu;
    packed[o] = sample.t;
    packed[o + 1] = sample.lat;
    packed[o + 2] = sample.lon;
    packed[o + 3] = sample.alt;
    packed[o + 4] = v ? v.e : Number.NaN;
    packed[o + 5] = v ? v.n : Number.NaN;
    packed[o + 6] = v ? v.u : Number.NaN;
  });
  return { metadata, samples: packed };
}

/** Inverse of packTrajectory. Does not re-validate: the packer only receives parsed data. */
export function unpackTrajectory({ metadata, samples: packed }: PackedTrajectory): Trajectory {
  const count = Math.floor(packed.length / PACKED_STRIDE);
  const samples = new Array<TrajectorySample>(count);
  for (let i = 0; i < count; i++) {
    const o = i * PACKED_STRIDE;
    const sample: TrajectorySample = {
      t: packed[o] ?? Number.NaN,
      lat: packed[o + 1] ?? Number.NaN,
      lon: packed[o + 2] ?? Number.NaN,
      alt: packed[o + 3] ?? Number.NaN,
    };
    const e = packed[o + 4] ?? Number.NaN;
    if (!Number.isNaN(e)) {
      sample.velEnu = { e, n: packed[o + 5] ?? Number.NaN, u: packed[o + 6] ?? Number.NaN };
    }
    samples[i] = sample;
  }
  return { ...metadata, samples };
}
