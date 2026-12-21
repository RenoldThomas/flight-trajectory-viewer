/**
 * Cross-checks the coordinate library against CesiumJS, an independent implementation.
 * Cesium is imported here only; the library itself has no Cesium dependency.
 */
import {
  Cartesian3,
  Cartographic,
  EllipsoidGeodesic,
  Math as CesiumMath,
  Matrix4,
  Transforms,
} from 'cesium';
import { describe, expect, it } from 'vitest';
import { ecefToGeodetic, geodeticToEcef } from './geodetic.ts';
import { greatCircleDistance, initialBearing } from './greatCircle.ts';
import { enuToEcef } from './localFrames.ts';
import { ecefDistance, randomGeodetic } from './testUtils.ts';

const toEcef = (c: Cartesian3) => ({ x: c.x, y: c.y, z: c.z });

describe('agreement with CesiumJS', () => {
  // Cesium's cartesianToCartographic is unreliable very far out, so stay within 2,000 km.
  const points = randomGeodetic(2_000, 99).map((p) => ({ ...p, height: p.height % 2_000_000 }));

  it('geodeticToEcef matches Cartesian3.fromDegrees to a micrometre', () => {
    for (const p of points) {
      const cesium = toEcef(Cartesian3.fromDegrees(p.lon, p.lat, p.height));
      expect(ecefDistance(geodeticToEcef(p), cesium)).toBeLessThan(1e-6);
    }
  });

  it('ecefToGeodetic matches Cartographic.fromCartesian to under a millimetre', () => {
    for (const p of points) {
      const ecef = geodeticToEcef(p);
      const cesium = Cartographic.fromCartesian(new Cartesian3(ecef.x, ecef.y, ecef.z));
      const ours = ecefToGeodetic(ecef);
      const cesiumBack = geodeticToEcef({
        lat: CesiumMath.toDegrees(cesium.latitude),
        lon: CesiumMath.toDegrees(cesium.longitude),
        height: cesium.height,
      });
      expect(ecefDistance(geodeticToEcef(ours), cesiumBack)).toBeLessThan(1e-3);
      expect(Math.abs(ours.height - cesium.height)).toBeLessThan(1e-3);
    }
  });

  it('enuToEcef matches Transforms.eastNorthUpToFixedFrame for references on the ellipsoid', () => {
    // Above the surface Cesium takes "up" from the ellipsoid gradient at the point, while this
    // library uses the geodetic normal (standard ENU). They match exactly at height 0 and drift
    // apart in proportion to height (measured: 0.2 mm at 100 m, 0.23 m at 100 km).
    const enu = { e: 1234.5, n: -678.9, u: 4321 };
    for (const reference of points.slice(0, 500).map((p) => ({ ...p, height: 0 }))) {
      const frame = Transforms.eastNorthUpToFixedFrame(
        Cartesian3.fromDegrees(reference.lon, reference.lat, reference.height),
      );
      const cesium = Matrix4.multiplyByPoint(
        frame,
        new Cartesian3(enu.e, enu.n, enu.u),
        new Cartesian3(),
      );
      expect(ecefDistance(enuToEcef(enu, reference), toEcef(cesium))).toBeLessThan(1e-6);
    }
  });

  it('spherical range is within 0.6% of the ellipsoidal geodesic; bearing within 1.5°', () => {
    const ends = randomGeodetic(2_000, 5);
    points.forEach((from, i) => {
      const to = ends[i];
      if (!to) return;
      const geodesic = new EllipsoidGeodesic(
        Cartographic.fromDegrees(from.lon, from.lat),
        Cartographic.fromDegrees(to.lon, to.lat),
      );
      const ellipsoidal = geodesic.surfaceDistance;
      // Skip near-antipodal pairs, where the geodesic itself is ill-conditioned.
      if (ellipsoidal > 19_000_000 || ellipsoidal < 1_000) return;
      expect(Math.abs(greatCircleDistance(from, to) - ellipsoidal) / ellipsoidal).toBeLessThan(
        0.006,
      );
      const cesiumBearing = CesiumMath.toDegrees(CesiumMath.zeroToTwoPi(geodesic.startHeading));
      const diff = Math.abs(((initialBearing(from, to) - cesiumBearing + 540) % 360) - 180);
      expect(diff).toBeLessThan(ellipsoidal < 500_000 ? 0.15 : 1.5);
    });
  });
});
