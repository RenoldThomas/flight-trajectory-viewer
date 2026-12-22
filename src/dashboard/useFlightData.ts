import { useEffect, useState } from 'react';
import { computeFlightData, type FlightData } from '../flight/flightData.ts';
import type { Trajectory } from '../trajectory/model.ts';

/**
 * The dashboard's derived data, computed in its own task after the trajectory is drawn.
 * At a million samples the computation takes about 0.3 s; run in the same task as Cesium
 * building the scene, the page froze for 0.6 s instead of two shorter pauses
 * (measured, see README). Returns null until the data is ready.
 */
export function useFlightData(trajectory: Trajectory): FlightData | null {
  const [entry, setEntry] = useState<{ trajectory: Trajectory; data: FlightData } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setEntry({ trajectory, data: computeFlightData(trajectory) });
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [trajectory]);

  return entry?.trajectory === trajectory ? entry.data : null;
}
