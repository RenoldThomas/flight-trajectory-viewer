import { create } from 'zustand';
import type { FlightEvent } from '../flight/events.ts';
import type { Trajectory } from '../trajectory/model.ts';
import { DEFAULT_SPEED, clamp, timeRange } from './timeline.ts';

export type CameraMode = 'free' | 'follow' | 'chase';
export const CAMERA_MODES: readonly CameraMode[] = ['free', 'follow', 'chase'];

export interface LoadedTrajectory {
  /** Increments on every load, so reloading the same file rebuilds the scene. */
  id: number;
  trajectory: Trajectory;
  sourceName: string;
  warnings: string[];
  /** Events reported by the source (a simulation); null means the dashboard derives them. */
  events: FlightEvent[] | null;
  /** First and last sample time, seconds since the epoch. */
  start: number;
  end: number;
}

export interface LoadFailure {
  fileName: string;
  errors: string[];
}

/** A jump in time requested by the UI; the Cesium clock applies it when `id` changes. */
export interface SeekRequest {
  id: number;
  time: number;
}

export interface AppState {
  loaded: LoadedTrajectory | null;
  loadFailure: LoadFailure | null;
  /** Name of a file being read and parsed, shown while the parse worker runs. */
  pendingLoad: string | null;
  isPlaying: boolean;
  speed: number;
  /** Playback time in seconds since the trajectory epoch (same axis as sample `t`). */
  currentTime: number;
  seekRequest: SeekRequest | null;
  cameraMode: CameraMode;
}

export interface AppActions {
  beginLoad: (fileName: string) => void;
  loadTrajectory: (
    trajectory: Trajectory,
    sourceName: string,
    warnings?: string[],
    events?: FlightEvent[] | null,
  ) => void;
  /** Removes the trajectory from the scene, e.g. while a live simulation draws its own. */
  unloadTrajectory: () => void;
  failLoad: (fileName: string, errors: string[]) => void;
  dismissLoadFailure: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setSpeed: (speed: number) => void;
  /** User-initiated jump; clamped to the trajectory and pushed to the Cesium clock. */
  seek: (time: number) => void;
  /** Clock-initiated update while playing; does not create a seek request. */
  syncTimeFromClock: (time: number) => void;
  reachedEnd: () => void;
  setCameraMode: (mode: CameraMode) => void;
}

export const initialAppState: AppState = {
  loaded: null,
  loadFailure: null,
  pendingLoad: null,
  isPlaying: false,
  speed: DEFAULT_SPEED,
  currentTime: 0,
  seekRequest: null,
  cameraMode: 'free',
};

export const useAppStore = create<AppState & AppActions>()((set, get) => {
  const seek = (time: number) => {
    const { loaded, seekRequest } = get();
    if (!loaded) return;
    const clamped = clamp(time, loaded.start, loaded.end);
    set({ currentTime: clamped, seekRequest: { id: (seekRequest?.id ?? 0) + 1, time: clamped } });
  };

  const play = () => {
    const { loaded, currentTime } = get();
    if (!loaded) return;
    if (currentTime >= loaded.end) seek(loaded.start);
    set({ isPlaying: true });
  };

  return {
    ...initialAppState,

    beginLoad: (fileName) => {
      set({ pendingLoad: fileName, loadFailure: null });
    },

    loadTrajectory: (trajectory, sourceName, warnings = [], events = null) => {
      const { start, end } = timeRange(trajectory);
      const { loaded, seekRequest } = get();
      set({
        loaded: { id: (loaded?.id ?? 0) + 1, trajectory, sourceName, warnings, events, start, end },
        loadFailure: null,
        pendingLoad: null,
        isPlaying: false,
        currentTime: start,
        seekRequest: { id: (seekRequest?.id ?? 0) + 1, time: start },
      });
    },

    unloadTrajectory: () => {
      set({ loaded: null, isPlaying: false, currentTime: 0, seekRequest: null });
    },

    failLoad: (fileName, errors) => {
      set({ loadFailure: { fileName, errors }, pendingLoad: null });
    },

    dismissLoadFailure: () => {
      set({ loadFailure: null });
    },

    play,
    pause: () => {
      set({ isPlaying: false });
    },
    togglePlay: () => {
      if (get().isPlaying) set({ isPlaying: false });
      else play();
    },

    setSpeed: (speed) => {
      if (Number.isFinite(speed) && speed > 0) set({ speed });
    },

    seek,

    syncTimeFromClock: (time) => {
      const { loaded } = get();
      if (loaded) set({ currentTime: clamp(time, loaded.start, loaded.end) });
    },

    reachedEnd: () => {
      const { loaded } = get();
      if (loaded) set({ isPlaying: false, currentTime: loaded.end });
    },

    setCameraMode: (cameraMode) => {
      set({ cameraMode });
    },
  };
});
