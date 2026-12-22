/**
 * The API the preload (./preload.cts) exposes to the web app as `window.desktop`. Types only:
 * shared by the preload, the main process (./readTrajectory.ts) and src/desktop/.
 */
export type OpenTrajectoryResult =
  | { ok: true; name: string; data: Uint8Array<ArrayBuffer> }
  | { ok: false; name: string; error: string };

export interface DesktopBridge {
  readonly platform: string;
  /** Shows the native open dialog; resolves to null if the user cancels. */
  openTrajectoryFile: () => Promise<OpenTrajectoryResult | null>;
  /** File ▸ Open Trajectory… (⌘O) in the app menu. Returns an unsubscribe function. */
  onOpenTrajectoryRequest: (callback: () => void) => () => void;
}
