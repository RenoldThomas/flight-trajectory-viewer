import { describe, expect, it } from 'vitest';
import { computeFlightData } from '../flight/flightData.ts';
import { parseTrajectoryFile } from './parse.ts';
import droneSurvey from './samples/drone-survey.csv?raw';
import glider from './samples/glider.csv?raw';
import soundingRocket from './samples/sounding-rocket.json?raw';

const SAMPLES = [
  { file: 'sounding-rocket.json', text: soundingRocket, vehicle: 'sounding-rocket', count: 358 },
  { file: 'glider.csv', text: glider, vehicle: 'glider', count: 181 },
  { file: 'drone-survey.csv', text: droneSurvey, vehicle: 'drone', count: 192 },
] as const;

describe('bundled sample trajectories', () => {
  it.each(SAMPLES)('$file parses cleanly with $count samples', ({ file, text, vehicle, count }) => {
    const result = parseTrajectoryFile(file, text);
    if (!result.ok) throw new Error(result.errors.join('\n'));

    expect(result.warnings).toEqual([]);
    expect(result.trajectory.vehicle).toBe(vehicle);
    expect(result.trajectory.samples).toHaveLength(count);
    expect(result.trajectory.samples.every((s) => s.velEnu !== undefined)).toBe(true);
  });

  it('converts the drone survey from feet to metres', () => {
    const result = parseTrajectoryFile('drone-survey.csv', droneSurvey);
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const altitudes = result.trajectory.samples.map((s) => s.alt);
    // Ground ~247 m above the ellipsoid, survey 90 m above ground.
    expect(Math.min(...altitudes)).toBeCloseTo(247, 1);
    expect(Math.max(...altitudes)).toBeCloseTo(337, 1);
  });

  it('gives the sounding rocket the simulated 124.7 km apogee', () => {
    const result = parseTrajectoryFile('sounding-rocket.json', soundingRocket);
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const apogee = Math.max(...result.trajectory.samples.map((s) => s.alt));
    // 1 s rows land within 0.01 km of the simulator's 124,686 m apogee.
    expect(apogee).toBeGreaterThan(124_670);
    expect(apogee).toBeLessThanOrEqual(124_687);
  });

  it('gives the sounding rocket a plausible dynamic pressure on the dashboard', () => {
    const result = parseTrajectoryFile('sounding-rocket.json', soundingRocket);
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const q = computeFlightData(result.trajectory).dynamicPressure;
    // The simulator's own max q is 190.8 kPa at T+20.5 s; 1 s rows sample just below it.
    expect(Math.max(...q)).toBeGreaterThan(185_000);
    expect(Math.max(...q)).toBeLessThanOrEqual(190_800);
  });
});
