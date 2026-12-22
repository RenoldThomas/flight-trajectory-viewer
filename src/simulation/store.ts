import { create } from 'zustand';
import type { SimError, SimEvent, SimulationResult, Summary, TrajectoryHeader } from './api.ts';
import type { LiveStatus } from './liveSession.ts';
import {
  convertDraft,
  defaultDraft,
  type Atmosphere,
  type DragModel,
  type FieldErrors,
  type FieldKey,
  type ScenarioDraft,
} from './scenario.ts';
import type { UnitSystem } from './units.ts';

export type ServiceState =
  | { status: 'unknown' }
  | { status: 'checking' }
  | { status: 'online'; version: string }
  | { status: 'offline'; error: SimError };

/** A POST /simulate run. */
export type RunState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'failed'; error: SimError }
  | { status: 'succeeded'; result: Omit<SimulationResult, 'trajectory'> };

/** A WebSocket /stream run, from connecting until it completes or is dismissed. */
export interface LiveState {
  /** Increments per live run, so the scene builds fresh entities. */
  id: number;
  status: LiveStatus;
  retry: number;
  maxRetries: number;
  retryInMs: number | null;
  header: TrajectoryHeader | null;
  rows: number[][];
  events: SimEvent[];
  summary: Summary | null;
  error: SimError | null;
  /** Launch azimuth, for a camera view from the side of the flight. */
  azimuthDeg: number;
}

export const REALTIME_FACTORS: readonly (number | null)[] = [1, 10, 50, null];
export const DEFAULT_REALTIME_FACTOR = 10;

export interface SimState {
  panelOpen: boolean;
  draft: ScenarioDraft;
  fieldErrors: FieldErrors;
  formErrors: string[];
  /** Live pacing: simulated seconds per second, or null for as fast as possible. */
  realtimeFactor: number | null;
  service: ServiceState;
  run: RunState;
  live: LiveState | null;
}

export interface SimActions {
  setPanelOpen: (open: boolean) => void;
  setValue: (key: FieldKey, text: string) => void;
  setDragModel: (model: DragModel) => void;
  setAtmosphere: (atmosphere: Atmosphere) => void;
  setUnitSystem: (system: UnitSystem) => void;
  resetDraft: () => void;
  setRealtimeFactor: (factor: number | null) => void;
  setErrors: (fieldErrors: FieldErrors, formErrors: string[]) => void;
}

export const initialSimState: SimState = {
  panelOpen: false,
  draft: defaultDraft(),
  fieldErrors: {},
  formErrors: [],
  realtimeFactor: DEFAULT_REALTIME_FACTOR,
  service: { status: 'unknown' },
  run: { status: 'idle' },
  live: null,
};

export const useSimStore = create<SimState & SimActions>()((set, get) => ({
  ...initialSimState,

  setPanelOpen: (panelOpen) => {
    set({ panelOpen });
  },

  setValue: (key, text) => {
    const { draft, fieldErrors } = get();
    // Editing a field clears its error; the rest stay until the next validation.
    const rest = Object.fromEntries(Object.entries(fieldErrors).filter(([k]) => k !== key));
    set({ draft: { ...draft, values: { ...draft.values, [key]: text } }, fieldErrors: rest });
  },

  setDragModel: (dragModel) => {
    set({ draft: { ...get().draft, dragModel } });
  },

  setAtmosphere: (atmosphere) => {
    set({ draft: { ...get().draft, atmosphere } });
  },

  setUnitSystem: (system) => {
    // Error messages quote limits in the old units, so clear them.
    set({ draft: convertDraft(get().draft, system), fieldErrors: {}, formErrors: [] });
  },

  resetDraft: () => {
    set({ draft: defaultDraft(get().draft.system), fieldErrors: {}, formErrors: [] });
  },

  setRealtimeFactor: (realtimeFactor) => {
    set({ realtimeFactor });
  },

  setErrors: (fieldErrors, formErrors) => {
    set({ fieldErrors, formErrors });
  },
}));
