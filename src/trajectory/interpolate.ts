import { geodeticToEcef } from '../geo/geodetic.ts';
import type { Ecef } from '../geo/types.ts';
import type { TrajectorySample } from './model.ts';

/**
 * Index of the last sample with `t <= time` (binary search; samples are strictly increasing).
 * Clamped to [0, length - 2] so it always starts a valid segment.
 */
export function segmentIndex(samples: readonly TrajectorySample[], time: number): number {
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((samples[mid]?.t ?? Infinity) <= time) low = mid;
    else high = mid - 1;
  }
  return Math.max(0, Math.min(low, samples.length - 2));
}

/**
 * Position at `time`, linearly interpolated in ECEF between the two neighbouring samples
 * (the same scheme as Cesium's default SampledPositionProperty), held at the ends.
 */
export function positionAt(samples: readonly TrajectorySample[], time: number): Ecef {
  const i = segmentIndex(samples, time);
  const a = samples[i];
  const b = samples[i + 1] ?? a;
  if (!a || !b) throw new Error('positionAt needs at least one sample');
  const pa = geodeticToEcef({ lat: a.lat, lon: a.lon, height: a.alt });
  const pb = geodeticToEcef({ lat: b.lat, lon: b.lon, height: b.alt });
  const span = b.t - a.t;
  const f = span > 0 ? Math.min(1, Math.max(0, (time - a.t) / span)) : 0;
  return {
    x: pa.x + (pb.x - pa.x) * f,
    y: pa.y + (pb.y - pa.y) * f,
    z: pa.z + (pb.z - pa.z) * f,
  };
}
