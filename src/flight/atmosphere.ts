/**
 * U.S. Standard Atmosphere 1976 below 86 km, isothermal above: a line-for-line port of
 * sim/src/flightsim/atmosphere.py so the dashboard's Mach and dynamic pressure agree with the
 * simulator. test-vectors/flight.json (recorded from the Python model) checks the port.
 */

export const G0 = 9.80665;
/** Specific gas constant for dry air (J/(kg K)). */
export const R_AIR = 287.05287;
/** Ratio of specific heats for air. */
export const GAMMA = 1.4;
/** Radius USSA-1976 uses to convert geometric to geopotential altitude (m). */
export const EARTH_RADIUS_FOR_GEOPOTENTIAL = 6_356_766;
const TOP_GEOPOTENTIAL_M = 84_852;
const LOWEST_ALTITUDE_M = -5_000;

/** [base geopotential altitude m, lapse rate K/m] */
const LAYERS: readonly (readonly [number, number])[] = [
  [0, -0.0065],
  [11_000, 0],
  [20_000, 0.001],
  [32_000, 0.0028],
  [47_000, 0],
  [51_000, -0.0028],
  [71_000, -0.002],
];

interface LayerBase {
  base: number;
  lapse: number;
  temperature: number;
  pressure: number;
}

function propagate(dh: number, lapse: number, t0: number, p0: number): [number, number] {
  if (lapse === 0) return [t0, p0 * Math.exp((-G0 * dh) / (R_AIR * t0))];
  const t1 = t0 + lapse * dh;
  return [t1, p0 * (t1 / t0) ** (-G0 / (R_AIR * lapse))];
}

const BASES: readonly LayerBase[] = (() => {
  const bases: LayerBase[] = [];
  let temperature = 288.15;
  let pressure = 101_325;
  LAYERS.forEach(([base, lapse], i) => {
    bases.push({ base, lapse, temperature, pressure });
    const top = LAYERS[i + 1]?.[0] ?? TOP_GEOPOTENTIAL_M;
    [temperature, pressure] = propagate(top - base, lapse, temperature, pressure);
  });
  bases.push({ base: TOP_GEOPOTENTIAL_M, lapse: 0, temperature, pressure });
  return bases;
})();

export interface AtmosphereState {
  temperatureK: number;
  pressurePa: number;
  densityKgM3: number;
  speedOfSoundMps: number;
}

export function geopotentialAltitude(geometricM: number): number {
  const r0 = EARTH_RADIUS_FOR_GEOPOTENTIAL;
  return (r0 * geometricM) / (r0 + geometricM);
}

/** Atmosphere at a geometric altitude (m above the ellipsoid, used as sea level). */
export function isa(geometricAltitudeM: number): AtmosphereState {
  const h = geopotentialAltitude(Math.max(geometricAltitudeM, LOWEST_ALTITUDE_M));
  let layer = BASES[0] as LayerBase;
  for (const candidate of BASES) if (h >= candidate.base) layer = candidate;
  const [temperatureK, pressurePa] = propagate(
    h - layer.base,
    layer.lapse,
    layer.temperature,
    layer.pressure,
  );
  return {
    temperatureK,
    pressurePa,
    densityKgM3: pressurePa / (R_AIR * temperatureK),
    speedOfSoundMps: Math.sqrt(GAMMA * R_AIR * temperatureK),
  };
}
