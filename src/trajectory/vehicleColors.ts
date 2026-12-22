import type { VehicleKind } from './model.ts';

/** Path and marker color of the loaded trajectory on the globe, by vehicle kind. */
export const VEHICLE_COLORS: Record<VehicleKind, string> = {
  'sounding-rocket': '#ff9f43',
  glider: '#54a0ff',
  drone: '#1dd1a1',
  other: '#f368e0',
};
