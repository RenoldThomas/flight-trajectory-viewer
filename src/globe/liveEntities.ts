import {
  ArcType,
  BoundingSphere,
  CallbackPositionProperty,
  CallbackProperty,
  Cartesian3,
  Color,
  Entity,
  HeadingPitchRange,
  Math as CesiumMath,
  Matrix4,
  PolylineDashMaterialProperty,
  type Viewer,
} from 'cesium';
import { SIDE_VIEW_PITCH, sideViewHeadingForBearing } from './framing.ts';
import {
  MAX_POLYLINE_POINTS,
  VEHICLE_COLORS,
  decimate,
  surfacePointBelow,
} from './trajectoryEntities.ts';
import { VehicleKindSchema } from '../trajectory/model.ts';

/** Smallest framed radius, so the first few metres off the rail are not a close-up. */
export const MIN_FRAME_RADIUS_M = 5_000;
/**
 * Cesium's viewBoundingSphere puts the camera at radius / tan(fov/2), which clips a sphere (it
 * needs radius / sin(fov/2)), and the downward pitch adds perspective; pad so the path fits.
 */
export const FRAME_MARGIN = 1.5;

export interface LiveEntities {
  path: Entity;
  vehicle: Entity;
  dropLine: Entity;
  all: Entity[];
  /**
   * What the entities draw, read by callback properties every frame. Replacing constant
   * properties instead makes Cesium rebuild static geometry asynchronously on every update; at a
   * few updates per second the rebuild never finishes and nothing is drawn.
   */
  state: { positions: Cartesian3[] };
}

/** Entities for a trajectory that is still arriving; updateLiveEntities fills them in. */
export function createLiveEntities(
  idPrefix: string,
  vehicleKind: string | undefined,
): LiveEntities {
  const kind = VehicleKindSchema.safeParse(vehicleKind);
  const color = Color.fromCssColorString(VEHICLE_COLORS[kind.success ? kind.data : 'other']);
  const state: LiveEntities['state'] = { positions: [] };
  const head = () => state.positions.at(-1);

  const path = new Entity({
    id: `${idPrefix}-path`,
    polyline: {
      positions: new CallbackProperty(() => state.positions, false),
      width: 3,
      material: color,
      arcType: ArcType.NONE,
    },
  });
  const vehicle = new Entity({
    id: `${idPrefix}-vehicle`,
    position: new CallbackPositionProperty(head, false),
    point: { pixelSize: 10, color, outlineColor: Color.BLACK, outlineWidth: 2 },
  });
  const dropLine = new Entity({
    id: `${idPrefix}-drop-line`,
    polyline: {
      positions: new CallbackProperty(() => {
        const top = head();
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
  return { path, vehicle, dropLine, all: [path, dropLine, vehicle], state };
}

/** ECEF positions from service rows, found by column name. */
export function livePositions(
  columns: readonly string[],
  rows: readonly (readonly number[])[],
): Cartesian3[] {
  const lat = columns.indexOf('lat_deg');
  const lon = columns.indexOf('lon_deg');
  const alt = columns.indexOf('alt_m');
  if (lat === -1 || lon === -1 || alt === -1) return [];
  return rows.map((row) => Cartesian3.fromDegrees(row[lon] ?? 0, row[lat] ?? 0, row[alt] ?? 0));
}

/** Shows the path so far, puts the vehicle at its end, and keeps the whole path in view. */
export function updateLiveEntities(
  viewer: Viewer,
  entities: LiveEntities,
  positions: readonly Cartesian3[],
  azimuthDeg: number,
): void {
  // decimate keeps the last point, so the vehicle stays at the newest sample.
  entities.state.positions = decimate(positions, MAX_POLYLINE_POINTS);
  if (positions.length > 0) {
    const sphere = BoundingSphere.fromPoints([...positions]);
    sphere.radius = Math.max(sphere.radius * FRAME_MARGIN, MIN_FRAME_RADIUS_M);
    const heading = sideViewHeadingForBearing(CesiumMath.toRadians(azimuthDeg));
    viewer.camera.viewBoundingSphere(sphere, new HeadingPitchRange(heading, SIDE_VIEW_PITCH, 0));
  }
  viewer.scene.requestRender();
}

/** viewBoundingSphere locks the camera onto the sphere; give normal control back. */
export function releaseLiveCamera(viewer: Viewer): void {
  viewer.camera.lookAtTransform(Matrix4.IDENTITY);
}
