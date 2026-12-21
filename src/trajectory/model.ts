import { z } from 'zod';

/**
 * Canonical in-memory trajectory model. Every parser converts to these units:
 *
 * | Field       | Unit | Meaning                                                        |
 * | ----------- | ---- | -------------------------------------------------------------- |
 * | `t`         | s    | Seconds since `epoch` (UTC). Strictly increasing.              |
 * | `lat`/`lon` | deg  | WGS84 geodetic latitude / longitude (east positive).           |
 * | `alt`       | m    | Height above the WGS84 ellipsoid (HAE), not above sea level.   |
 * | `velEnu`    | m/s  | Velocity in the local East-North-Up frame at that sample.       |
 *
 * Height reference: only `WGS84_ELLIPSOID` is supported. Converting mean-sea-level heights
 * needs a geoid model (e.g. EGM96), which is out of scope; the files must say which they use.
 */

export const HEIGHT_REFERENCE = 'WGS84_ELLIPSOID';

/** Generic vehicle classes; used for labels and styling only, not for any dynamics. */
export const VehicleKindSchema = z.enum(['sounding-rocket', 'glider', 'drone', 'other'], {
  error: 'vehicle must be one of: sounding-rocket, glider, drone, other',
});
export type VehicleKind = z.infer<typeof VehicleKindSchema>;

/** Sanity bounds for generic atmospheric and suborbital flight, in canonical units. */
export const LIMITS = {
  minAltM: -1_000,
  maxAltM: 2_000_000,
  maxSpeedMps: 12_000,
  minSamples: 2,
  maxSamples: 1_000_000,
} as const;

const between = (min: number, max: number, unit: string) => {
  const range = `must be between ${String(min)} and ${String(max)}${unit}`;
  const message = (iss: { input?: unknown }) => `${range} (got ${String(iss.input)})`;
  return z
    .number({ error: 'must be a number' })
    .min(min, { error: message })
    .max(max, { error: message });
};

const speedComponent = between(-LIMITS.maxSpeedMps, LIMITS.maxSpeedMps, ' m/s');

export const TrajectorySampleSchema = z.object({
  t: z.number({ error: 'must be a finite number' }),
  lat: between(-90, 90, ' deg'),
  lon: between(-180, 180, ' deg'),
  alt: between(LIMITS.minAltM, LIMITS.maxAltM, ' m'),
  velEnu: z.object({ e: speedComponent, n: speedComponent, u: speedComponent }).optional(),
});
export type TrajectorySample = z.infer<typeof TrajectorySampleSchema>;

export const TrajectoryMetadataSchema = z.object({
  name: z
    .string({ error: 'name is required' })
    .trim()
    .min(1, { error: 'name must not be empty' })
    .max(200, { error: 'name must be at most 200 characters' }),
  vehicle: VehicleKindSchema.default('other'),
  epoch: z.iso.datetime({
    error: 'epoch must be an ISO 8601 UTC time such as 2026-06-01T15:00:00Z',
  }),
  heightReference: z.literal(HEIGHT_REFERENCE, {
    error:
      'height_reference must be WGS84_ELLIPSOID (height above the WGS84 ellipsoid); mean-sea-level heights are not supported',
  }),
});
export type TrajectoryMetadata = z.infer<typeof TrajectoryMetadataSchema>;

export const TrajectorySamplesSchema = z
  .array(TrajectorySampleSchema)
  .min(LIMITS.minSamples, { error: `needs at least ${String(LIMITS.minSamples)} samples` })
  .max(LIMITS.maxSamples, {
    error: `has more than ${LIMITS.maxSamples.toLocaleString('en-US')} samples`,
  })
  .superRefine((samples, ctx) => {
    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1];
      const curr = samples[i];
      if (prev && curr && !(curr.t > prev.t)) {
        ctx.addIssue({
          code: 'custom',
          path: [i, 't'],
          message: `time must increase (got ${String(curr.t)} s after ${String(prev.t)} s)`,
        });
      }
    }
  });

export const TrajectorySchema = TrajectoryMetadataSchema.extend({
  samples: TrajectorySamplesSchema,
});
export type Trajectory = z.infer<typeof TrajectorySchema>;
