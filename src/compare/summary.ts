/**
 * Headline numbers for comparing trajectories: apogee, ground range and flight time. The same
 * definitions as the simulator's summary, read off the samples, so files, simulations and
 * exports compare alike.
 */
import { greatCircleDistance } from '../geo/greatCircle.ts';
import type { Trajectory } from '../trajectory/model.ts';

export interface FlightSummary {
  /** Highest sample, metres above the WGS84 ellipsoid. */
  apogeeM: number;
  /** Seconds after the first sample at which the highest sample occurs. */
  apogeeTimeS: number;
  /** Great-circle distance from the first to the last sample, metres. */
  groundRangeM: number;
  /** Last sample time minus first sample time, seconds. */
  flightTimeS: number;
}

export function summarize({ samples }: Trajectory): FlightSummary {
  const first = samples[0];
  const last = samples.at(-1);
  if (!first || !last) throw new Error('A trajectory needs at least one sample');
  let top = first;
  for (const sample of samples) if (sample.alt > top.alt) top = sample;
  return {
    apogeeM: top.alt,
    apogeeTimeS: top.t - first.t,
    groundRangeM: greatCircleDistance(first, last),
    flightTimeS: last.t - first.t,
  };
}

export const COMPARED = ['apogeeM', 'groundRangeM', 'flightTimeS'] as const;
export type Compared = (typeof COMPARED)[number];

export type Delta = Record<Compared, number>;

/** `other` minus `reference`, per compared quantity. */
export function delta(other: FlightSummary, reference: FlightSummary): Delta {
  return {
    apogeeM: other.apogeeM - reference.apogeeM,
    groundRangeM: other.groundRangeM - reference.groundRangeM,
    flightTimeS: other.flightTimeS - reference.flightTimeS,
  };
}
