/** Unit conversion constants and helpers. Canonical units are SI (m, s, m/s) and radians. */

export const DEG_PER_RAD = 180 / Math.PI;
export const RAD_PER_DEG = Math.PI / 180;

/** International foot (exact). */
export const M_PER_FT = 0.3048;
/** International nautical mile (exact). */
export const M_PER_NMI = 1852;
export const M_PER_KM = 1000;
/** 1 knot = 1 nmi/h. */
export const MPS_PER_KNOT = M_PER_NMI / 3600;

export const degToRad = (deg: number): number => deg * RAD_PER_DEG;
export const radToDeg = (rad: number): number => rad * DEG_PER_RAD;
export const ftToM = (ft: number): number => ft * M_PER_FT;
export const mToFt = (m: number): number => m / M_PER_FT;
export const knotsToMps = (kn: number): number => kn * MPS_PER_KNOT;
export const mpsToKnots = (mps: number): number => mps / MPS_PER_KNOT;
export const nmiToM = (nmi: number): number => nmi * M_PER_NMI;
export const mToNmi = (m: number): number => m / M_PER_NMI;

/** Wraps an angle in degrees to [0, 360). */
export function wrapDegrees360(deg: number): number {
  const wrapped = deg % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}
