/**
 * The desktop app's preload exposes `window.desktop` (electron/preload.cts). In the browser it
 * is undefined and the app uses its normal file input.
 */
import type { DesktopBridge } from '../../electron/bridge.ts';
import { loadTrajectoryFile } from '../loading/loadTrajectory.ts';
import { useAppStore } from '../playback/store.ts';

export type { DesktopBridge, OpenTrajectoryResult } from '../../electron/bridge.ts';

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

export const desktopBridge = (): DesktopBridge | undefined => window.desktop;

/** Opens a file through the native dialog and loads it like a dropped file. */
export async function openWithDesktopDialog(bridge: DesktopBridge): Promise<void> {
  const result = await bridge.openTrajectoryFile();
  if (!result) return;
  if (!result.ok) {
    useAppStore.getState().failLoad(result.name, [result.error]);
    return;
  }
  await loadTrajectoryFile(new File([result.data], result.name));
}
