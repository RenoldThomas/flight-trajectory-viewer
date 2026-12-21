import { geodeticToEcef } from './geodetic.ts';
import type { Ecef, Enu, Geodetic, Ned } from './types.ts';
import { degToRad } from './units.ts';

/**
 * Rows of the rotation from ECEF to the local East-North-Up frame at geodetic (φ, λ):
 *
 *   ê = [ −sin λ,        cos λ,         0     ]
 *   n̂ = [ −sin φ cos λ, −sin φ sin λ,  cos φ ]
 *   û = [  cos φ cos λ,  cos φ sin λ,  sin φ ]
 *
 * "Up" is the ellipsoid normal (geodetic latitude), not the direction away from Earth's centre.
 */
export interface EnuBasis {
  east: Ecef;
  north: Ecef;
  up: Ecef;
}

export function enuBasis(lat: number, lon: number): EnuBasis {
  const phi = degToRad(lat);
  const lambda = degToRad(lon);
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLambda = Math.sin(lambda);
  const cosLambda = Math.cos(lambda);
  return {
    east: { x: -sinLambda, y: cosLambda, z: 0 },
    north: { x: -sinPhi * cosLambda, y: -sinPhi * sinLambda, z: cosPhi },
    up: { x: cosPhi * cosLambda, y: cosPhi * sinLambda, z: sinPhi },
  };
}

const dot = (a: Ecef, b: Ecef) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Rotates an ECEF vector (e.g. a velocity) into ENU components at the reference point. */
export function ecefVectorToEnu(vector: Ecef, reference: Geodetic): Enu {
  const { east, north, up } = enuBasis(reference.lat, reference.lon);
  return { e: dot(east, vector), n: dot(north, vector), u: dot(up, vector) };
}

/** Rotates ENU components at the reference point back into an ECEF vector (transpose). */
export function enuVectorToEcef({ e, n, u }: Enu, reference: Geodetic): Ecef {
  const { east, north, up } = enuBasis(reference.lat, reference.lon);
  return {
    x: east.x * e + north.x * n + up.x * u,
    y: east.y * e + north.y * n + up.y * u,
    z: east.z * e + north.z * n + up.z * u,
  };
}

/** Position of an ECEF point in the ENU frame centred on `reference`. */
export function ecefToEnu(point: Ecef, reference: Geodetic): Enu {
  const origin = geodeticToEcef(reference);
  return ecefVectorToEnu(
    { x: point.x - origin.x, y: point.y - origin.y, z: point.z - origin.z },
    reference,
  );
}

/** ECEF point for ENU coordinates in the frame centred on `reference`. */
export function enuToEcef(enu: Enu, reference: Geodetic): Ecef {
  const origin = geodeticToEcef(reference);
  const offset = enuVectorToEcef(enu, reference);
  return { x: origin.x + offset.x, y: origin.y + offset.y, z: origin.z + offset.z };
}

/** Convenience: a geodetic point's ENU position relative to `reference`. */
export function geodeticToEnu(point: Geodetic, reference: Geodetic): Enu {
  return ecefToEnu(geodeticToEcef(point), reference);
}

/** NED is ENU with the first two axes swapped and the vertical flipped. */
export const enuToNed = ({ e, n, u }: Enu): Ned => ({ n, e, d: -u });
export const nedToEnu = ({ n, e, d }: Ned): Enu => ({ e, n, u: -d });
