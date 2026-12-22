import { create } from 'zustand';
import type { Trajectory } from '../trajectory/model.ts';
import { summarize, type FlightSummary } from './summary.ts';

/**
 * Overlay colors, in slot order. Blue, orange and aqua from the reference categorical palette's
 * dark steps: as a set of three they pass the all-pairs colour-vision checks on the app's
 * background (worst CVD ΔE 12.8, normal-vision ΔE 19.4, contrast ≥ 3:1), which is why there
 * are at most three. Each overlay is also named on the globe and in the table.
 */
export const OVERLAY_COLORS = ['#338ced', '#e76624', '#00a888'] as const;
export const MAX_OVERLAYS = OVERLAY_COLORS.length;

export interface Overlay {
  id: number;
  name: string;
  /** File name, sample name, or "Simulation: …". */
  sourceName: string;
  color: string;
  trajectory: Trajectory;
  summary: FlightSummary;
}

export interface CompareState {
  open: boolean;
  overlays: Overlay[];
  /** Last refusal (list full, duplicate), shown until the next change. */
  notice: string | null;
}

export interface CompareActions {
  setOpen: (open: boolean) => void;
  /** Adds a trajectory, unless the list is full or it is already there. Returns whether added. */
  addOverlay: (trajectory: Trajectory, sourceName: string) => boolean;
  removeOverlay: (id: number) => void;
  setNotice: (notice: string | null) => void;
  clear: () => void;
}

export const initialCompareState: CompareState = { open: false, overlays: [], notice: null };

let nextId = 1;

export const useCompareStore = create<CompareState & CompareActions>()((set, get) => ({
  ...initialCompareState,

  setOpen: (open) => {
    set({ open });
  },

  addOverlay: (trajectory, sourceName) => {
    const { overlays } = get();
    if (overlays.some((o) => o.trajectory === trajectory)) {
      set({ notice: `“${trajectory.name}” is already in the comparison.` });
      return false;
    }
    // A color stays with its trajectory: a new one takes the first free slot.
    const color = OVERLAY_COLORS.find((c) => !overlays.some((o) => o.color === c));
    if (!color) {
      set({ notice: `At most ${String(MAX_OVERLAYS)} trajectories; remove one to add another.` });
      return false;
    }
    const overlay: Overlay = {
      id: nextId++,
      name: trajectory.name,
      sourceName,
      color,
      trajectory,
      summary: summarize(trajectory),
    };
    set({ overlays: [...overlays, overlay], notice: null });
    return true;
  },

  removeOverlay: (id) => {
    set({ overlays: get().overlays.filter((o) => o.id !== id), notice: null });
  },

  setNotice: (notice) => {
    set({ notice });
  },

  clear: () => {
    set({ overlays: [], notice: null });
  },
}));
