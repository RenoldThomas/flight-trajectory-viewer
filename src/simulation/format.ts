import { formatDistance } from '../telemetry/format.ts';
import type { SimError, Summary } from './api.ts';

export const EVENT_LABELS: Record<string, string> = {
  rail_exit: 'Rail exit',
  max_q: 'Max q',
  burnout: 'Burnout',
  apogee: 'Apogee',
  impact: 'Impact',
  max_time: 'Time limit reached',
};

export const eventLabel = (name: string): string => EVENT_LABELS[name] ?? name;

export const formatSeconds = (s: number): string => `${s.toFixed(1)} s`;

export function summaryRows(summary: Summary): [string, string][] {
  const rows: [string, string][] = [
    ['Apogee', summary.apogee_m === null ? '—' : formatDistance(summary.apogee_m)],
    ['Ground range', formatDistance(summary.ground_range_m)],
    ['Flight time', formatSeconds(summary.flight_time_s)],
    ['Max dynamic pressure', `${(summary.max_q_pa / 1000).toFixed(1)} kPa`],
    ['Max Mach', summary.max_mach.toFixed(2)],
    ['Burnout', formatSeconds(summary.burnout_time_s)],
  ];
  if (summary.rail_exit_speed_mps !== null) {
    rows.push(['Rail exit speed', `${summary.rail_exit_speed_mps.toFixed(1)} m/s`]);
  }
  if (summary.termination === 'max_time') rows.push(['Ended by', 'time limit (no impact)']);
  return rows;
}

/** What to tell the user, including how to fix the common case of no running service. */
export function errorHelp(error: SimError): string | undefined {
  if (error.kind === 'network' || error.kind === 'timeout') {
    return 'Start the service: cd sim && .venv/bin/uvicorn flightsim.api:app --port 8000';
  }
  if (error.kind === 'protocol') return 'The service may be a different version from this app.';
  return undefined;
}
