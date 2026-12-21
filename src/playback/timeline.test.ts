import { describe, expect, it } from 'vitest';
import type { Trajectory } from '../trajectory/model.ts';
import { clamp, formatDuration, formatMissionTime, formatUtcClock, timeRange } from './timeline.ts';

const trajectory: Trajectory = {
  name: 'Test',
  vehicle: 'other',
  epoch: '2026-06-01T15:00:00Z',
  heightReference: 'WGS84_ELLIPSOID',
  samples: [
    { t: 5, lat: 0, lon: 0, alt: 0 },
    { t: 12.5, lat: 0, lon: 0, alt: 10 },
  ],
};

describe('timeRange', () => {
  it('spans the first to last sample time', () => {
    expect(timeRange(trajectory)).toEqual({ start: 5, end: 12.5 });
  });
});

describe('clamp', () => {
  it.each([
    [-1, 0],
    [5, 5],
    [11, 10],
  ])('clamps %d into [0, 10] as %d', (value, expected) => {
    expect(clamp(value, 0, 10)).toBe(expected);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00.0'],
    [9.94, '0:09.9'],
    [59.96, '1:00.0'],
    [75.21, '1:15.2'],
    [3599.99, '1:00:00.0'],
    [3725.4, '1:02:05.4'],
    [-3.2, '-0:03.2'],
  ])('formats %d s as %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('formatMissionTime', () => {
  it('counts from the first sample', () => {
    expect(formatMissionTime(70.31, 5)).toBe('T+1:05.3');
    expect(formatMissionTime(3, 5)).toBe('T-0:02.0');
  });
});

describe('formatUtcClock', () => {
  it('adds seconds to the epoch and shows UTC time to tenths', () => {
    expect(formatUtcClock('2026-06-01T15:00:00Z', 83.44)).toBe('15:01:23.4Z');
    expect(formatUtcClock('2026-06-01T23:59:59Z', 2)).toBe('00:00:01.0Z');
  });
});
