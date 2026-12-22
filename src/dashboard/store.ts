import { create } from 'zustand';
import type { UnitSystem } from '../flight/displayUnits.ts';

interface DashboardState {
  open: boolean;
  unitSystem: UnitSystem;
  setOpen: (open: boolean) => void;
  setUnitSystem: (system: UnitSystem) => void;
}

export const initialDashboardState = { open: true, unitSystem: 'si' as UnitSystem };

export const useDashboardStore = create<DashboardState>()((set) => ({
  ...initialDashboardState,
  setOpen: (open) => {
    set({ open });
  },
  setUnitSystem: (unitSystem) => {
    set({ unitSystem });
  },
}));
