/**
 * Static paths for comparison: other trajectories, each in its own color and named at its apogee.
 */
import { ArcType, Cartesian2, Cartesian3, Color, Entity, LabelStyle, VerticalOrigin } from 'cesium';
import type { Overlay } from '../compare/store.ts';
import { decimate } from './trajectoryEntities.ts';

/** Comparison paths are context, not the playback subject: fewer points than the main path. */
export const MAX_OVERLAY_POINTS = 5_000;

function nameLabel(id: string, text: string, position: Cartesian3, color: Color): Entity {
  return new Entity({
    id,
    position,
    point: { pixelSize: 7, color, outlineColor: Color.BLACK, outlineWidth: 1.5 },
    label: {
      text,
      font: '12px system-ui, sans-serif',
      fillColor: Color.WHITE,
      outlineColor: Color.BLACK,
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: VerticalOrigin.BOTTOM,
      pixelOffset: new Cartesian2(0, -10),
    },
  });
}

export function buildOverlayEntities(overlay: Overlay): Entity[] {
  const { samples } = overlay.trajectory;
  const color = Color.fromCssColorString(overlay.color);
  const positions = decimate(samples, MAX_OVERLAY_POINTS).map((s) =>
    Cartesian3.fromDegrees(s.lon, s.lat, s.alt),
  );
  let top = samples[0];
  for (const s of samples) if (top && s.alt > top.alt) top = s;
  const entities = [
    new Entity({
      id: `overlay-${String(overlay.id)}-path`,
      polyline: { positions, width: 2, material: color, arcType: ArcType.NONE },
    }),
  ];
  if (top) {
    entities.push(
      nameLabel(
        `overlay-${String(overlay.id)}-label`,
        overlay.name,
        Cartesian3.fromDegrees(top.lon, top.lat, top.alt),
        color,
      ),
    );
  }
  return entities;
}
