/**
 * Event markers for the dashboard. A simulation reports its own events (rail exit, burnout,
 * max q, apogee, impact); for a loaded file only what can be read off the data is marked.
 */
import { argMax, type FlightData } from './flightData.ts';

export interface FlightEvent {
  /** Machine name, e.g. "apogee" or "burnout". */
  name: string;
  /** Seconds since the trajectory epoch. */
  t: number;
  label: string;
  source: 'simulation' | 'derived';
}

export const EVENT_LABELS: Record<string, string> = {
  rail_exit: 'Rail exit',
  max_q: 'Max q',
  burnout: 'Burnout',
  apogee: 'Apogee',
  impact: 'Impact',
  max_time: 'Time limit reached',
};

export const eventLabel = (name: string): string => EVENT_LABELS[name] ?? name;

/** A peak counts only if it is not at either end of the data. */
const isInterior = (i: number, n: number) => i > 0 && i < n - 1;

/**
 * Apogee (highest sample) and max q (highest still-air dynamic pressure), each only when the
 * peak lies inside the data. Burnout and impact cannot be read reliably off positions, so a
 * file shows them only if it came from the simulator.
 */
export function deriveEvents(data: FlightData): FlightEvent[] {
  const found: FlightEvent[] = [];
  const add = (name: string, i: number) => {
    if (isInterior(i, data.length)) {
      found.push({ name, t: data.t[i] as number, label: eventLabel(name), source: 'derived' });
    }
  };
  add('max_q', argMax(data.dynamicPressure));
  add('apogee', argMax(data.alt));
  return found.sort((a, b) => a.t - b.t);
}

export function simulationEvents(events: readonly { name: string; t_s: number }[]): FlightEvent[] {
  return events.map((e) => ({
    name: e.name,
    t: e.t_s,
    label: eventLabel(e.name),
    source: 'simulation',
  }));
}
