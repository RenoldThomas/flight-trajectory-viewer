# Coordinate frames

The library in [`src/geo/`](../src/geo/) converts between the frames below. It is plain
TypeScript with **no CesiumJS dependency** (an ESLint rule fails the build if `src/geo` imports
`cesium`); Cesium is used only in tests as an independent cross-check.

```mermaid
flowchart LR
  G["Geodetic<br/>lat, lon (deg), h (m)"] -- geodeticToEcef --> E["ECEF<br/>x, y, z (m)"]
  E -- ecefToGeodetic --> G
  E -- "ecefToEnu (about a reference)" --> L["ENU<br/>e, n, u (m)"]
  L -- enuToEcef --> E
  L -- enuToNed --> N["NED<br/>n, e, d (m)"]
  N -- nedToEnu --> L
```

## Reference ellipsoid: WGS84

| Constant                   | Symbol | Value                         |
| -------------------------- | ------ | ----------------------------- |
| Semi-major axis            | a      | 6 378 137.0 m                 |
| Flattening                 | f      | 1 / 298.257223563             |
| Semi-minor axis            | b      | a (1 − f) ≈ 6 356 752.3142 m  |
| First eccentricity squared | e²     | f (2 − f) ≈ 0.00669437999014  |
| Mean radius (IUGG R1)      | R      | (2a + b) / 3 ≈ 6 371 008.77 m |

Source: NIMA TR8350.2, _Department of Defense World Geodetic System 1984_.

## Frames and conventions

**Geodetic** (`Geodetic`): latitude φ in degrees (north positive), longitude λ in degrees (east
positive), and height h in metres **above the WGS84 ellipsoid** (HAE). Not above mean sea level:
the two differ by the geoid undulation (about −106 m to +85 m worldwide). Geodetic latitude is
the angle of the ellipsoid _normal_, not of the line to Earth's centre.

**ECEF** (`Ecef`): Earth-Centred, Earth-Fixed Cartesian metres. +x through (0°, 0°), +y through
(0°, 90° E), +z through the north pole. Rotates with the Earth.

**ENU** (`Enu`): a local tangent frame at a reference point. East, North, and Up, where Up is
the ellipsoid normal at the reference. Right-handed (ê × n̂ = û).

**NED** (`Ned`): North, East, Down; the usual aircraft/GNC convention. NED = (n, e, −u).

**Bearing / heading**: degrees clockwise from true north, in [0, 360).

## Conversions

**Geodetic → ECEF** (exact):

```
N(φ) = a / √(1 − e² sin²φ)         prime-vertical radius of curvature
x = (N + h) cos φ cos λ
y = (N + h) cos φ sin λ
z = (N (1 − e²) + h) sin φ
```

**ECEF → geodetic**: Heikkinen's closed-form solution (no iteration), as given by Zhu, _Conversion
of Earth-centered Earth-fixed coordinates to geodetic coordinates_, IEEE Trans. Aerospace and
Electronic Systems 30(3), 1994. Points on the polar axis are handled as a special case (the
formula takes the square root of a value that rounds slightly negative there).

**ECEF ↔ ENU**: subtract the reference point's ECEF position, then rotate with

```
       ⎡ −sin λ        cos λ         0    ⎤
R  =   ⎢ −sin φ cos λ  −sin φ sin λ  cos φ ⎥     enu = R (p − p_ref),   p = Rᵀ enu + p_ref
       ⎣  cos φ cos λ   cos φ sin λ  sin φ ⎦
```

**Velocity**: velocities are vectors, so only the rotation applies (`ecefVectorToEnu`,
`enuVectorToEcef`); the reference height does not matter.

**Great-circle range and bearing**: haversine distance and initial bearing on a sphere of the
mean radius R. This is a deliberate simplification for UI readouts; see the accuracy table.

## Accuracy (measured by the test suite)

| Check                                                   | Result                                    |
| ------------------------------------------------------- | ----------------------------------------- |
| geodetic → ECEF → geodetic, 10,000 random points        | < 1 mm (heights −1 km to 36,000 km)       |
| ECEF → geodetic → ECEF, 10,000 random points            | < 1 mm (radii 6,300 km to 42,200 km)      |
| ENU → ECEF → ENU, 2,000 random point/reference pairs    | < 1 mm                                    |
| `geodeticToEcef` vs Cesium `Cartesian3.fromDegrees`     | < 1 µm                                    |
| `ecefToGeodetic` vs Cesium `Cartographic.fromCartesian` | < 1 mm                                    |
| `enuToEcef` vs Cesium `eastNorthUpToFixedFrame` (h = 0) | < 1 µm                                    |
| Spherical range vs Cesium ellipsoidal geodesic          | worst 0.55% (5,000 random pairs)          |
| Spherical bearing vs ellipsoidal geodesic               | worst 0.11° under 500 km, 1.5° any length |

"Random" points come from a seeded generator, so the tests are reproducible.

### A difference from Cesium worth knowing

For a reference point **above** the ellipsoid, Cesium's `Transforms.eastNorthUpToFixedFrame`
takes "up" from the ellipsoid gradient at that point, while this library uses the geodetic
normal at the reference's latitude (the standard ENU definition). They agree exactly at h = 0
and drift apart in proportion to height: about 0.2 mm at 100 m and 0.23 m at 100 km for an
offset of ~4.7 km. The UI's launch sites are on or near the surface, so this does not matter
there.

## In the app

The panel **From launch site** shows the vehicle relative to the first sample:

- **East / North / Up**: ENU position in the launch site's tangent frame.
- **Ground range / bearing**: great-circle distance and initial bearing from the launch site.
- **Height (HAE)**: height above the ellipsoid.

The vehicle position at the playback time is interpolated linearly in ECEF between samples, the
same scheme as Cesium's default `SampledPositionProperty`.

A worked check with the sounding-rocket sample at T+2:56 (near apogee): East 39.95 km, North
−13.37 km, Up 124.55 km, ground range 41.24 km, bearing 108.6°, height 124.68 km.

- Up is 0.14 km less than the height because the surface curves away from the tangent plane:
  over 41.2 km that drop is d² / 2R ≈ 0.133 km.
- √(E² + N²) = 42.13 km is 2.2% more than the 41.24 km ground range: at 124.6 km altitude,
  horizontal distances in the tangent frame scale by about (R + h) / R = 1.020, and the spherical
  ground range uses the mean radius, about 0.2% less than the ellipsoid's radius of curvature in
  this direction.
- The bearing is 1.4° north of the 110° launch azimuth. The simulator aims the launch in the
  geodetic frame (normal to the ellipsoid), but its gravity points at Earth's centre; at 37.8° N
  the two differ by 0.19°, and a near-vertical launch turns that into a heading change. Launched
  from the equator, where they coincide, the same vehicle lands on a bearing of 110.1°.

## Limitations

- No geoid model, so mean-sea-level heights are not supported (files must use HAE).
- Range and bearing are spherical, not ellipsoidal (Vincenty/Karney geodesics are not
  implemented).
- No time-dependent frames (ECI, Earth rotation, polar motion); ECEF is treated as fixed.
