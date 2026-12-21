// Writes test-vectors/coordinates.json: coordinate conversions computed by CesiumJS, an
// independent implementation. Both the TypeScript library (src/geo) and the Python simulator
// (sim/src/flightsim/frames.py) are tested against this file.
// Run with: npm run test-vectors

import { Cartesian3, Matrix4, Transforms } from 'cesium';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../test-vectors/coordinates.json', import.meta.url));

const POINTS = [
  { name: 'equator, prime meridian', lat: 0, lon: 0, height: 0 },
  { name: 'north pole', lat: 90, lon: 0, height: 0 },
  { name: 'south pole, 1 km up', lat: -90, lon: 0, height: 1000 },
  { name: 'coastal launch site', lat: 37.8402, lon: -75.4788, height: 0 },
  { name: 'Pittsburgh, 300 m', lat: 40.4406, lon: -79.9959, height: 300 },
  { name: 'Sydney, sea level', lat: -33.8688, lon: 151.2093, height: 0 },
  { name: 'antimeridian', lat: 10, lon: 180, height: 0 },
  { name: 'Dead Sea depth', lat: 31.5, lon: 35.5, height: -430 },
  { name: 'Kármán line', lat: 45, lon: -120, height: 100_000 },
  { name: 'low orbit altitude', lat: -60, lon: 60, height: 400_000 },
  { name: 'high latitude', lat: 89.9, lon: -45, height: 5_000 },
];

const ENU_CASES = [
  {
    reference: { lat: 37.8402, lon: -75.4788, height: 0 },
    point: { lat: 37.9, lon: -75.3, height: 120_000 },
  },
  {
    reference: { lat: 40.4406, lon: -79.9959, height: 0 },
    point: { lat: 40.4361, lon: -79.9442, height: 337 },
  },
  {
    reference: { lat: -33.8688, lon: 151.2093, height: 0 },
    point: { lat: -34, lon: 151, height: 10_000 },
  },
  { reference: { lat: 0, lon: 179.9, height: 0 }, point: { lat: 0.1, lon: -179.9, height: 50 } },
  { reference: { lat: 89, lon: 0, height: 0 }, point: { lat: 89.5, lon: 90, height: 2_000 } },
];

const toArray = (c) => [c.x, c.y, c.z];
const ecef = ({ lat, lon, height }) => Cartesian3.fromDegrees(lon, lat, height);

const vectors = {
  description:
    'Coordinate conversions computed with CesiumJS (WGS84). Degrees, metres. ENU references are on the ellipsoid (height 0), where Cesium and the standard geodetic ENU definition agree exactly.',
  generator: 'scripts/generate-test-vectors.js',
  geodetic_ecef: POINTS.map((p) => ({ ...p, ecef: toArray(ecef(p)) })),
  enu: ENU_CASES.map(({ reference, point }) => {
    const toEnu = Matrix4.inverseTransformation(
      Transforms.eastNorthUpToFixedFrame(ecef(reference)),
      new Matrix4(),
    );
    return {
      reference,
      point,
      enu: toArray(Matrix4.multiplyByPoint(toEnu, ecef(point), new Cartesian3())),
    };
  }),
};

writeFileSync(OUT, `${JSON.stringify(vectors, null, 2)}\n`);
console.log(
  `Wrote ${vectors.geodetic_ecef.length} geodetic/ECEF and ${vectors.enu.length} ENU vectors to ${OUT}`,
);
