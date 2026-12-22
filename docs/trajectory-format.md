# Trajectory file format

The viewer loads trajectories from **CSV** or **JSON**. Both formats carry the same metadata and
the same unit-suffixed columns, and both are converted to one canonical model
([`src/trajectory/model.ts`](../src/trajectory/model.ts)).

## Metadata

| Key                | Required | Value                                                                 |
| ------------------ | -------- | --------------------------------------------------------------------- |
| `name`             | yes      | Display name, 1–200 characters                                        |
| `epoch`            | yes      | ISO 8601 UTC time that `t = 0` refers to, e.g. `2026-06-01T15:00:00Z` |
| `height_reference` | yes      | Must be `WGS84_ELLIPSOID` (see below)                                 |
| `vehicle`          | no       | `sounding-rocket`, `glider`, `drone`, or `other` (default)            |

### Height reference

Altitude is **height above the WGS84 ellipsoid (HAE)**, the same reference GNSS receivers and
CesiumJS use. It is _not_ height above mean sea level: the two differ by the geoid undulation,
which ranges from about −106 m to +85 m worldwide (about −33 m around Pittsburgh). Converting MSL
heights needs a geoid model such as EGM96, which is not implemented, so files must declare
`height_reference: WGS84_ELLIPSOID` and anything else is rejected.

## Columns

Each column header is `<quantity>_<unit>`. Values are converted to the canonical unit on load.

| Quantity       | Meaning                                      | Required    | Units (canonical first)    |
| -------------- | -------------------------------------------- | ----------- | -------------------------- |
| `t`            | Time since `epoch`, strictly increasing      | yes         | `s`, `ms`, `min`           |
| `lat`          | WGS84 geodetic latitude, −90…90              | yes         | `deg`, `rad`               |
| `lon`          | Longitude, east positive, −180…180           | yes         | `deg`, `rad`               |
| `alt`          | Height above the WGS84 ellipsoid             | yes         | `m`, `km`, `ft`            |
| `ve`/`vn`/`vu` | Velocity East / North / Up (local ENU frame) | all or none | `mps`, `kmps`, `fps`, `kn` |

Headers are case-insensitive. Unrecognized columns (e.g. `mach`) are ignored with a warning.
Sanity limits: altitude −1 km to 2,000 km, each velocity component within ±12 km/s, 2 to
1,000,000 samples.

## CSV

`# key: value` lines before the header are metadata. Other `#` lines and blank lines are ignored.
Values are plain comma-separated numbers (no quoting).

Example (the first rows of `samples/glider.csv`):

```csv
# name: Glider S-turn descent (synthetic)
# vehicle: glider
# epoch: 2026-07-04T18:00:00Z
# height_reference: WGS84_ELLIPSOID
t_s,lat_deg,lon_deg,alt_m,ve_mps,vn_mps,vu_mps
0,40.4406,-79.9959,2000,-25,0,-1.3
5,40.4406461,-79.9973753,1993.5,-24.896,2.275,-1.3
```

## JSON

Example (the first rows of `samples/sounding-rocket.json`, velocity columns omitted):

```json
{
  "format": "flight-trajectory/v1",
  "name": "Sounding rocket (simulated)",
  "vehicle": "sounding-rocket",
  "epoch": "2026-06-01T15:00:00Z",
  "height_reference": "WGS84_ELLIPSOID",
  "columns": ["t_s", "lat_deg", "lon_deg", "alt_m"],
  "rows": [
    [0.0, 37.8402, -75.4788, 0.0],
    [1.0, 37.8401923, -75.478773, 27.03]
  ]
}
```

Rows are arrays in `columns` order, which keeps large files compact.

## Errors

Problems are reported together, with the file location and column, for example:

```
line 14, lat_deg: must be between -90 and 90 deg (got 95.2)
rows[3], vu_mps: "12k" is not a number
line 9, t_s: time must increase (got 1 s after 2 s)
```

At most 20 problems are listed, followed by a count of the rest.

## Sample files

[`src/trajectory/samples/`](../src/trajectory/samples/) holds three small examples:

| File                   | Format | Units                   | Samples | Source                                     |
| ---------------------- | ------ | ----------------------- | ------- | ------------------------------------------ |
| `sounding-rocket.json` | JSON   | SI                      | 358     | the simulator's default scenario, 1 s rows |
| `glider.csv`           | CSV    | SI                      | 181     | synthetic                                  |
| `drone-survey.csv`     | CSV    | feet, ft/s (on purpose) | 192     | synthetic                                  |

The rocket is written by `sim/scripts/record_sample.py`, and a pytest fails if it no longer
matches the simulator. The glider and drone come from `npm run samples`: flat-earth kinematics,
not simulation output. Before v1.0.0 the rocket was synthetic too, and drag-free; its dashboard
showed a maximum dynamic pressure of 1.15 MPa, several times what a real sounding rocket sees.
