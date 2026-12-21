import { describe, expect, it } from 'vitest';
import { parseTrajectoryFile } from './parse.ts';
import droneSurvey from './samples/drone-survey.csv?raw';
import glider from './samples/glider.csv?raw';
import soundingRocket from './samples/sounding-rocket.json?raw';

const SAMPLES = [
  { file: 'sounding-rocket.json', text: soundingRocket, vehicle: 'sounding-rocket', count: 159 },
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

  it('gives the sounding rocket a ~113 km apogee', () => {
    const result = parseTrajectoryFile('sounding-rocket.json', soundingRocket);
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const apogee = Math.max(...result.trajectory.samples.map((s) => s.alt));
    expect(apogee).toBeGreaterThan(110_000);
    expect(apogee).toBeLessThan(116_000);
  });
});
