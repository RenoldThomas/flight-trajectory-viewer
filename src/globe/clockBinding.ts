import { ClockRange, ClockStep, JulianDate, type Clock, type Viewer } from 'cesium';
import { useAppStore, type AppState } from '../playback/store.ts';

export interface ClockBounds {
  epoch: JulianDate;
  start: JulianDate;
  stop: JulianDate;
}

/**
 * Two-way bridge between the playback store and the Cesium clock.
 * - Store → clock: play/pause, speed, and seek requests.
 * - Clock → store: the current time on every tick, and "reached the end".
 * Because the scene uses requestRenderMode, each animated tick also requests a frame.
 * Returns a function that removes the bridge.
 */
export function bindClockToStore(viewer: Viewer, { epoch, start, stop }: ClockBounds): () => void {
  const { clock, scene } = viewer;
  clock.startTime = start.clone();
  clock.stopTime = stop.clone();
  clock.currentTime = start.clone();
  clock.clockRange = ClockRange.CLAMPED;
  clock.clockStep = ClockStep.SYSTEM_CLOCK_MULTIPLIER;

  const applyStore = (state: AppState, previous?: AppState) => {
    clock.shouldAnimate = state.isPlaying;
    clock.multiplier = state.speed;
    if (state.seekRequest && state.seekRequest !== previous?.seekRequest) {
      clock.currentTime = JulianDate.addSeconds(epoch, state.seekRequest.time, new JulianDate());
    }
    scene.requestRender();
  };

  const onTick = (ticked: Clock) => {
    const store = useAppStore.getState();
    const t = JulianDate.secondsDifference(ticked.currentTime, epoch);
    if (Math.abs(t - store.currentTime) > 1e-6) store.syncTimeFromClock(t);
    if (!ticked.shouldAnimate) return;
    scene.requestRender();
    if (JulianDate.greaterThanOrEquals(ticked.currentTime, ticked.stopTime)) store.reachedEnd();
  };

  applyStore(useAppStore.getState());
  const unsubscribe = useAppStore.subscribe(applyStore);
  const removeTick = clock.onTick.addEventListener(onTick);

  return () => {
    unsubscribe();
    removeTick();
    if (!viewer.isDestroyed()) clock.shouldAnimate = false;
  };
}
