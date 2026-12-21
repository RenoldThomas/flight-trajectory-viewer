import { ImageryLayer, Ion, OpenStreetMapImageryProvider, Terrain, Viewer } from 'cesium';
import { OSM_TILE_URL, resolveImagery } from './imagery.ts';

/** Viewer options that do not depend on the imagery source. */
const BASE_OPTIONS = {
  // Only render when something changes (camera move, data update) to save GPU/battery.
  requestRenderMode: true,
  maximumRenderTimeChange: Infinity,
  // Built-in widgets we do not use: playback controls are custom React UI (M3),
  // and the geocoder / layer picker depend on Cesium ion.
  animation: false,
  timeline: false,
  baseLayerPicker: false,
  geocoder: false,
  infoBox: false,
  selectionIndicator: false,
  navigationHelpButton: false,
  fullscreenButton: false,
  sceneModePicker: true,
  homeButton: true,
} satisfies Viewer.ConstructorOptions;

/** Creates a Cesium Viewer in `container`, using ion imagery and terrain if a token is given, else OSM. */
export function createViewer(container: HTMLElement, ionToken: string | undefined): Viewer {
  const imagery = resolveImagery(ionToken);

  if (imagery.kind === 'ion') {
    Ion.defaultAccessToken = imagery.token;
    return new Viewer(container, {
      ...BASE_OPTIONS,
      baseLayer: ImageryLayer.fromWorldImagery({}),
      terrain: Terrain.fromWorldTerrain(),
    });
  }

  const osmProvider = new OpenStreetMapImageryProvider({ url: OSM_TILE_URL });
  return new Viewer(container, {
    ...BASE_OPTIONS,
    // Cesium's .d.ts declares UrlTemplateImageryProvider without `extends ImageryProvider`,
    // although it is one at runtime (this is the pattern in Cesium's own ImageryLayer docs).
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
    baseLayer: new ImageryLayer(osmProvider),
  });
}
