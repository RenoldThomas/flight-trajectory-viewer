/** Adding trajectories to the comparison from the loaded one, a file, or the desktop dialog. */
import type { DesktopBridge } from '../desktop/bridge.ts';
import { parseFile } from '../loading/loadTrajectory.ts';
import { useAppStore } from '../playback/store.ts';
import { useCompareStore } from './store.ts';

const compare = () => useCompareStore.getState();

/** Keeps the loaded trajectory in the comparison, so loading or simulating another keeps it. */
export function keepLoaded(): boolean {
  const loaded = useAppStore.getState().loaded;
  return loaded ? compare().addOverlay(loaded.trajectory, loaded.sourceName) : false;
}

export async function addFileToComparison(file: File): Promise<boolean> {
  const result = await parseFile(file);
  if (!result.ok) {
    const more = result.errors.length > 1 ? ` (and ${String(result.errors.length - 1)} more)` : '';
    compare().setNotice(`Could not add “${file.name}”: ${result.errors[0] ?? ''}${more}`);
    return false;
  }
  return compare().addOverlay(result.trajectory, file.name);
}

/** Desktop app: the native open dialog, through the preload bridge. */
export async function addFromDesktopDialog(bridge: DesktopBridge): Promise<boolean> {
  const result = await bridge.openTrajectoryFile();
  if (!result) return false;
  if (!result.ok) {
    compare().setNotice(`Could not add “${result.name}”: ${result.error}`);
    return false;
  }
  return addFileToComparison(new File([result.data], result.name));
}
