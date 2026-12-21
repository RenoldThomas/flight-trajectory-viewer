import {
  ArcType,
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  Entity,
  ExtrapolationType,
  JulianDate,
  LabelStyle,
  PolylineDashMaterialProperty,
  SampledPositionProperty,
  TimeInterval,
  TimeIntervalCollection,
  VerticalOrigin,
} from 'cesium';
import type { Trajectory, TrajectorySample, VehicleKind } from '../trajectory/model.ts';

/** Static polylines are downsampled to this many points; the moving vehicle uses every sample. */
export const MAX_POLYLINE_POINTS = 20_000;
/** Upper bound on points the trail draws per frame. */
const MAX_TRAIL_POINTS = 5_000;

export const VEHICLE_COLORS: Record<VehicleKind, string> = {
  'sounding-rocket': '#ff9f43',
  glider: '#54a0ff',
  drone: '#1dd1a1',
  other: '#f368e0',
};

export interface TrajectoryEntities {
  epoch: JulianDate;
  start: JulianDate;
  stop: JulianDate;
  /** Moving point with a trailing path. */
  vehicle: Entity;
  /** Full planned path, faint. */
  path: Entity;
  /** Path projected onto the ground. */
  groundTrack: Entity;
  /** Dashed line from the vehicle straight down to the ellipsoid surface. */
  dropLine: Entity;
  all: Entity[];
}

/** Evenly picks at most `maxCount` items, always keeping the first and last. */
export function decimate<T>(items: readonly T[], maxCount: number): T[] {
  if (maxCount < 2) throw new RangeError('maxCount must be at least 2');
  if (items.length <= maxCount) return [...items];
  const step = (items.length - 1) / (maxCount - 1);
  const result: T[] = [];
  for (let i = 0; i < maxCount; i++) {
    const item = items[Math.round(i * step)];
    if (item !== undefined) result.push(item);
  }
  return result;
}

/** Trail sampling step in seconds: the median sample spacing, coarsened for very long flights. */
export function trailResolutionSeconds(samples: readonly TrajectorySample[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (a && b) gaps.push(b.t - a.t);
  }
  gaps.sort((x, y) => x - y);
  const median = gaps[Math.floor(gaps.length / 2)] ?? 1;
  const first = samples[0]?.t ?? 0;
  const last = samples.at(-1)?.t ?? first;
  return Math.max(median, (last - first) / MAX_TRAIL_POINTS);
}

/** The point on the WGS84 ellipsoid (height 0) directly below `position`. */
export function surfacePointBelow(position: Cartesian3): Cartesian3 {
  const cartographic = Cartographic.fromCartesian(position);
  return Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, 0);
}

/** Builds the Cesium entities for one trajectory. Entity ids start with `idPrefix`. */
export function buildTrajectoryEntities(
  trajectory: Trajectory,
  idPrefix: string,
): TrajectoryEntities {
  const epoch = JulianDate.fromIso8601(trajectory.epoch);
  const times = trajectory.samples.map((s) => JulianDate.addSeconds(epoch, s.t, new JulianDate()));
  const positions = trajectory.samples.map((s) => Cartesian3.fromDegrees(s.lon, s.lat, s.alt));
  const start = times[0];
  const stop = times.at(-1);
  if (!start || !stop) throw new Error('A trajectory needs at least one sample');

  const position = new SampledPositionProperty();
  position.addSamples(times, positions);
  position.forwardExtrapolationType = ExtrapolationType.HOLD;
  position.backwardExtrapolationType = ExtrapolationType.HOLD;

  const availability = new TimeIntervalCollection([new TimeInterval({ start, stop })]);
  const color = Color.fromCssColorString(VEHICLE_COLORS[trajectory.vehicle]);

  const vehicle = new Entity({
    id: `${idPrefix}-vehicle`,
    name: trajectory.name,
    availability,
    position,
    point: { pixelSize: 10, color, outlineColor: Color.BLACK, outlineWidth: 2 },
    label: {
      text: trajectory.name,
      font: '13px system-ui, sans-serif',
      fillColor: Color.WHITE,
      outlineColor: Color.BLACK,
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: VerticalOrigin.BOTTOM,
      pixelOffset: new Cartesian2(0, -14),
    },
    path: {
      leadTime: 0,
      trailTime: JulianDate.secondsDifference(stop, start),
      resolution: trailResolutionSeconds(trajectory.samples),
      width: 3,
      material: color,
    },
  });

  const path = new Entity({
    id: `${idPrefix}-path`,
    polyline: {
      positions: decimate(positions, MAX_POLYLINE_POINTS),
      width: 1.5,
      material: color.withAlpha(0.35),
      arcType: ArcType.NONE,
    },
  });

  const groundTrack = new Entity({
    id: `${idPrefix}-ground-track`,
    polyline: {
      positions: decimate(trajectory.samples, MAX_POLYLINE_POINTS).map((s) =>
        Cartesian3.fromDegrees(s.lon, s.lat, 0),
      ),
      clampToGround: true,
      width: 2,
      material: Color.WHITE.withAlpha(0.55),
    },
  });

  const dropLine = new Entity({
    id: `${idPrefix}-drop-line`,
    availability,
    polyline: {
      positions: new CallbackProperty((time) => {
        const top = time ? position.getValue(time) : undefined;
        return top ? [top, surfacePointBelow(top)] : [];
      }, false),
      width: 1,
      material: new PolylineDashMaterialProperty({
        color: Color.YELLOW.withAlpha(0.8),
        dashLength: 12,
      }),
      arcType: ArcType.NONE,
    },
  });

  return {
    epoch,
    start,
    stop,
    vehicle,
    path,
    groundTrack,
    dropLine,
    all: [path, groundTrack, dropLine, vehicle],
  };
}
