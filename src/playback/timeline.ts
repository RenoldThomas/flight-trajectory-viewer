import type { Trajectory } from '../trajectory/model.ts';

/** Playback speed multipliers offered in the UI (1 = real time). */
export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2, 5, 10, 25, 50, 100] as const;
export const DEFAULT_SPEED = 10;

/** First and last sample time, in seconds since the trajectory epoch. */
export interface TimeRange {
  start: number;
  end: number;
}

export function timeRange(trajectory: Trajectory): TimeRange {
  const first = trajectory.samples[0];
  const last = trajectory.samples.at(-1);
  if (!first || !last) throw new Error('A trajectory needs at least one sample');
  return { start: first.t, end: last.t };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Formats seconds as "m:ss.s", or "h:mm:ss.s" past an hour. Rounds to tenths first. */
export function formatDuration(seconds: number): string {
  const sign = seconds < 0 ? '-' : '';
  const tenths = Math.round(Math.abs(seconds) * 10);
  const hours = Math.floor(tenths / 36_000);
  const minutes = Math.floor((tenths % 36_000) / 600);
  const secs = (tenths % 600) / 10;
  const secText = `${pad2(Math.floor(secs))}.${String(tenths % 10)}`;
  return hours > 0
    ? `${sign}${String(hours)}:${pad2(minutes)}:${secText}`
    : `${sign}${String(minutes)}:${secText}`;
}

/** Mission elapsed time relative to the first sample, e.g. "T+1:05.3". */
export function formatMissionTime(t: number, start: number): string {
  const elapsed = t - start;
  return elapsed < 0 ? `T-${formatDuration(-elapsed)}` : `T+${formatDuration(elapsed)}`;
}

/** UTC wall-clock time of `t` seconds after `epochIso`, e.g. "15:01:23.4Z". */
export function formatUtcClock(epochIso: string, t: number): string {
  const ms = Date.parse(epochIso) + Math.round(t * 1000);
  return `${new Date(ms).toISOString().slice(11, 21)}Z`;
}
