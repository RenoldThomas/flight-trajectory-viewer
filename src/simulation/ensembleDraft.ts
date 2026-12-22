/**
 * Ensemble settings as typed in the form, and their validation. Limits mirror
 * sim/src/flightsim/ensemble.py; the service checks them again (and the step budget).
 */
import type { EnsembleRequest, Perturbations } from './api.ts';
import type { ScenarioRequest } from './scenario.ts';

export type EnsembleFieldKey = 'runs' | 'seed' | 'dragPct' | 'thrustPct' | 'windSdMps';

export interface EnsembleFieldSpec {
  key: EnsembleFieldKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  integer: boolean;
  default: number;
  hint?: string;
}

export const ENSEMBLE_FIELDS: readonly EnsembleFieldSpec[] = [
  {
    key: 'runs',
    label: 'Runs',
    unit: '',
    min: 2,
    max: 200,
    integer: true,
    default: 30,
    hint: 'About 0.7 s each at the default time step; runs × max time ÷ time step ≤ 4,000,000',
  },
  {
    key: 'seed',
    label: 'Seed',
    unit: '',
    min: 0,
    max: 2 ** 32 - 1,
    integer: true,
    default: 1,
    hint: 'Same seed, same runs',
  },
  {
    key: 'dragPct',
    label: 'Drag spread',
    unit: '%',
    min: 0,
    max: 50,
    integer: false,
    default: 5,
    hint: 'Standard deviation of a scale factor on every drag coefficient',
  },
  {
    key: 'thrustPct',
    label: 'Thrust spread',
    unit: '%',
    min: 0,
    max: 20,
    integer: false,
    default: 2,
    hint: 'Standard deviation of a scale factor on thrust',
  },
  {
    key: 'windSdMps',
    label: 'Wind spread',
    unit: 'm/s',
    min: 0,
    max: 20,
    integer: false,
    default: 2,
    hint: 'Standard deviation of east and north wind added to the scenario’s wind',
  },
];

export type EnsembleDraft = Record<EnsembleFieldKey, string>;
export type EnsembleErrors = Partial<Record<EnsembleFieldKey, string>>;

export const defaultEnsembleDraft = (): EnsembleDraft =>
  Object.fromEntries(ENSEMBLE_FIELDS.map((f) => [f.key, String(f.default)])) as EnsembleDraft;

export type EnsembleSettings = Omit<EnsembleRequest, 'scenario'>;

export function validateEnsembleDraft(
  draft: EnsembleDraft,
): { ok: true; settings: EnsembleSettings } | { ok: false; errors: EnsembleErrors } {
  const errors: EnsembleErrors = {};
  const values = {} as Record<EnsembleFieldKey, number>;
  for (const f of ENSEMBLE_FIELDS) {
    const text = draft[f.key].trim();
    const value = text === '' ? NaN : Number(text);
    if (text === '') errors[f.key] = 'Required';
    else if (!Number.isFinite(value)) errors[f.key] = 'Must be a number';
    else if (f.integer && !Number.isInteger(value)) errors[f.key] = 'Must be a whole number';
    else if (value < f.min || value > f.max)
      errors[f.key] = `Must be from ${String(f.min)} to ${String(f.max)}`;
    else values[f.key] = value;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const perturbations: Perturbations = {
    drag_scale_sd: values.dragPct / 100,
    thrust_scale_sd: values.thrustPct / 100,
    wind_sd_mps: values.windSdMps,
  };
  return { ok: true, settings: { runs: values.runs, seed: values.seed, perturbations } };
}

/** The request for a validated scenario and settings. Paths: 100 points per run. */
export const ensembleRequest = (
  scenario: ScenarioRequest,
  settings: EnsembleSettings,
): EnsembleRequest => ({ scenario, ...settings, path_points: 100 });
