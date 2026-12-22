/**
 * Constants and pure helpers shared by the Electron main process and its tests. No Electron
 * imports here, so Vitest can test them in plain Node.
 */
import path from 'node:path';

/** The renderer is served from app://bundle/, never file:// (Electron security checklist #18). */
export const APP_SCHEME = 'app';
export const APP_HOST = 'bundle';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

/** IPC channels. */
export const OPEN_TRAJECTORY_CHANNEL = 'trajectory:open';
export const MENU_OPEN_CHANNEL = 'menu:open-trajectory';

/** Same limit as the web app's file reader (src/loading/readFile.ts); a test keeps them equal. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const TRAJECTORY_EXTENSIONS = ['csv', 'json'];

/**
 * Content-Security-Policy for every page the app serves. Inline and remote scripts are not
 * allowed. Two compromises, both measured in the packaged app (docs/desktop.md):
 * - 'unsafe-eval': Knockout, the binding library inside CesiumJS's Viewer widgets, compiles
 *   every data-bind attribute with `new Function`; without it the app does not start. The
 *   renderer loads only the app's own files and is sandboxed.
 * - 'unsafe-inline' styles: CesiumJS's widgets and uPlot set inline styles.
 * Cesium also needs WebAssembly, blob: workers, and imagery from OpenStreetMap or Cesium ion;
 * the simulation service runs on localhost.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.cesium.com",
  "connect-src 'self' data: blob: https://*.cesium.com https://tile.openstreetmap.org http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:*",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Maps an app://bundle/... URL to a file inside `root`, or null if it is for another host or
 * would escape the root (e.g. "/../../etc/passwd", percent-encoded or not).
 */
export function resolveAppPath(root: string, requestUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return null;
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(root, relative);
  const fromRoot = path.relative(root, resolved);
  if (fromRoot === '' || fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) return null;
  return resolved;
}

/** OpenStreetMap's standard tile server, the imagery used without a Cesium ion token. */
export const OSM_TILE_URLS = ['https://tile.openstreetmap.org/*'];

/**
 * OpenStreetMap's tile usage policy (https://operations.osmfoundation.org/policies/tiles/)
 * asks apps for a distinct, stable User-Agent and says native apps must not send a Referer.
 * Electron's default User-Agent got every tile replaced by an "Access blocked" image.
 */
export function osmUserAgent(version: string): string {
  return `FlightTrajectoryViewer/${version} (+https://github.com/RenoldThomas/flight-trajectory-viewer)`;
}

/** Request headers for a tile request: the app's User-Agent, and no Referer. */
export function osmRequestHeaders(
  headers: Record<string, string>,
  version: string,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    if (lower !== 'referer' && lower !== 'user-agent') result[name] = value;
  }
  result['User-Agent'] = osmUserAgent(version);
  return result;
}

/** Only https links leave the app, and they open in the user's browser. */
export function isSafeExternalUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * True for URLs of the app itself (navigation anywhere else is blocked). Compares scheme and
 * host: Node's URL parser reports the origin of a custom scheme as "null".
 */
export function isAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST;
  } catch {
    return false;
  }
}
