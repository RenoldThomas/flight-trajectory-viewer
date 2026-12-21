import type { JulianDate } from 'cesium';
import { useEffect } from 'react';
import { bindClockToStore } from './clockBinding.ts';
import { useViewer } from './ViewerContext.ts';

export interface ClockSyncProps {
  epoch: JulianDate;
  start: JulianDate;
  stop: JulianDate;
}

/** Keeps the Cesium clock and the playback store in sync while mounted. */
export function ClockSync({ epoch, start, stop }: ClockSyncProps) {
  const viewer = useViewer();
  useEffect(() => bindClockToStore(viewer, { epoch, start, stop }), [viewer, epoch, start, stop]);
  return null;
}
