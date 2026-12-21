/**
 * Scenario parameters for the simulation service. One table (SCENARIO_FIELDS) drives the form,
 * the request schema, and the error messages. The limits mirror sim/src/flightsim/scenario.py;
 * the server re-validates everything and its 422 errors are mapped back onto the same fields.
 */
import { z } from 'zod';
import { toFiniteNumber } from '../trajectory/normalize.ts';
import { fromSi, formatNumber, toSi, unitFor, type Dimension, type UnitSystem } from './units.ts';

export type GroupId = 'launch' | 'vehicle' | 'environment' | 'numerics';

export const GROUPS: readonly { id: GroupId; label: string }[] = [
  { id: 'launch', label: 'Launch' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'environment', label: 'Environment' },
  { id: 'numerics', label: 'Numerics' },
];

export interface FieldSpec {
  /** Dotted path in the request body, matching the server's error `loc`. */
  key: string;
  group: GroupId;
  label: string;
  dimension: Dimension;
  /** Limits and default in SI units. */
  min: number;
  max: number;
  minExclusive?: boolean;
  maxExclusive?: boolean;
  default: number;
  hint?: string;
}

export const SCENARIO_FIELDS = [
  {
    key: 'launch.lat_deg',
    group: 'launch',
    label: 'Latitude',
    dimension: 'angle',
    min: -90,
    max: 90,
    default: 37.8402,
    hint: 'North positive',
  },
  {
    key: 'launch.lon_deg',
    group: 'launch',
    label: 'Longitude',
    dimension: 'angle',
    min: -180,
    max: 180,
    default: -75.4788,
    hint: 'East positive',
  },
  {
    key: 'launch.alt_m',
    group: 'launch',
    label: 'Height',
    dimension: 'length',
    min: -500,
    max: 9_000,
    default: 0,
    hint: 'Above the WGS84 ellipsoid',
  },
  {
    key: 'launch.elevation_deg',
    group: 'launch',
    label: 'Rail elevation',
    dimension: 'angle',
    min: 0,
    minExclusive: true,
    max: 90,
    default: 85,
    hint: 'Above the horizon',
  },
  {
    key: 'launch.azimuth_deg',
    group: 'launch',
    label: 'Rail azimuth',
    dimension: 'angle',
    min: 0,
    max: 360,
    maxExclusive: true,
    default: 110,
    hint: 'Clockwise from north',
  },
  {
    key: 'launch.rail_length_m',
    group: 'launch',
    label: 'Rail length',
    dimension: 'length',
    min: 0,
    max: 100,
    default: 6,
  },
  {
    key: 'vehicle.dry_mass_kg',
    group: 'vehicle',
    label: 'Dry mass',
    dimension: 'mass',
    min: 0,
    minExclusive: true,
    max: 10_000,
    default: 20,
  },
  {
    key: 'vehicle.propellant_mass_kg',
    group: 'vehicle',
    label: 'Propellant mass',
    dimension: 'mass',
    min: 0,
    minExclusive: true,
    max: 10_000,
    default: 35,
  },
  {
    key: 'vehicle.thrust_n',
    group: 'vehicle',
    label: 'Thrust',
    dimension: 'force',
    min: 0,
    minExclusive: true,
    max: 500_000,
    default: 3_500,
    hint: 'Constant during the burn',
  },
  {
    key: 'vehicle.burn_time_s',
    group: 'vehicle',
    label: 'Burn time',
    dimension: 'time',
    min: 0,
    minExclusive: true,
    max: 300,
    default: 28,
  },
  {
    key: 'vehicle.reference_area_m2',
    group: 'vehicle',
    label: 'Reference area',
    dimension: 'area',
    min: 0,
    minExclusive: true,
    max: 10,
    default: 0.0177,
    hint: 'Area for the drag coefficient',
  },
  {
    key: 'vehicle.drag.cd',
    group: 'vehicle',
    label: 'Drag coefficient',
    dimension: 'ratio',
    min: 0,
    max: 5,
    default: 0.5,
  },
  {
    key: 'environment.wind_mps.e',
    group: 'environment',
    label: 'Wind east',
    dimension: 'speed',
    min: -100,
    max: 100,
    default: 0,
    hint: 'Velocity of the air, toward east',
  },
  {
    key: 'environment.wind_mps.n',
    group: 'environment',
    label: 'Wind north',
    dimension: 'speed',
    min: -100,
    max: 100,
    default: 0,
  },
  {
    key: 'environment.wind_mps.u',
    group: 'environment',
    label: 'Wind up',
    dimension: 'speed',
    min: -20,
    max: 20,
    default: 0,
  },
  {
    key: 'numerics.dt_s',
    group: 'numerics',
    label: 'Time step',
    dimension: 'time',
    min: 0.001,
    max: 1,
    default: 0.02,
    hint: 'RK4 integration step',
  },
  {
    key: 'numerics.output_interval_s',
    group: 'numerics',
    label: 'Output interval',
    dimension: 'time',
    min: 0.01,
    max: 60,
    default: 0.5,
    hint: 'Time between samples',
  },
  {
    key: 'numerics.max_time_s',
    group: 'numerics',
    label: 'Time limit',
    dimension: 'time',
    min: 0,
    minExclusive: true,
    max: 3_600,
    default: 1_800,
  },
] as const satisfies readonly FieldSpec[];

export type FieldKey = (typeof SCENARIO_FIELDS)[number]['key'];
export const MAX_STEPS = 2_000_000;

const FIELD_BY_KEY = new Map<string, FieldSpec>(SCENARIO_FIELDS.map((f) => [f.key, f]));
export const fieldSpec = (key: FieldKey): FieldSpec => FIELD_BY_KEY.get(key) as FieldSpec;
export const isFieldKey = (key: string): key is FieldKey => FIELD_BY_KEY.has(key);

export type DragModel = 'mach_table' | 'constant';
export type Atmosphere = 'isa' | 'vacuum';

/** What the form edits: text exactly as typed, in the current unit system. */
export interface ScenarioDraft {
  system: UnitSystem;
  values: Record<FieldKey, string>;
  dragModel: DragModel;
  atmosphere: Atmosphere;
}

/** Fields that are not sent, and so not validated, with the current choices. */
export const isFieldActive = (key: FieldKey, draft: Pick<ScenarioDraft, 'dragModel'>): boolean =>
  key !== 'vehicle.drag.cd' || draft.dragModel === 'constant';

// ---- Request schema (what POST /simulate and WS /stream accept as a scenario) ----

const bounded = (key: FieldKey) => {
  const spec = fieldSpec(key);
  const lower = z.number();
  const withMin = spec.minExclusive ? lower.gt(spec.min) : lower.gte(spec.min);
  return spec.maxExclusive ? withMin.lt(spec.max) : withMin.lte(spec.max);
};

export const ScenarioRequestSchema = z.object({
  launch: z.object({
    lat_deg: bounded('launch.lat_deg'),
    lon_deg: bounded('launch.lon_deg'),
    alt_m: bounded('launch.alt_m'),
    elevation_deg: bounded('launch.elevation_deg'),
    azimuth_deg: bounded('launch.azimuth_deg'),
    rail_length_m: bounded('launch.rail_length_m'),
  }),
  vehicle: z.object({
    dry_mass_kg: bounded('vehicle.dry_mass_kg'),
    propellant_mass_kg: bounded('vehicle.propellant_mass_kg'),
    thrust_n: bounded('vehicle.thrust_n'),
    burn_time_s: bounded('vehicle.burn_time_s'),
    reference_area_m2: bounded('vehicle.reference_area_m2'),
    /** Omitted: the server's default Mach-number table. */
    drag: z.object({ model: z.literal('constant'), cd: bounded('vehicle.drag.cd') }).optional(),
  }),
  environment: z.object({
    atmosphere: z.enum(['isa', 'vacuum']),
    wind_mps: z.object({
      e: bounded('environment.wind_mps.e'),
      n: bounded('environment.wind_mps.n'),
      u: bounded('environment.wind_mps.u'),
    }),
  }),
  numerics: z
    .object({
      dt_s: bounded('numerics.dt_s'),
      output_interval_s: bounded('numerics.output_interval_s'),
      max_time_s: bounded('numerics.max_time_s'),
    })
    .superRefine((n, ctx) => {
      if (n.output_interval_s < n.dt_s) {
        ctx.addIssue({
          code: 'custom',
          path: ['output_interval_s'],
          message: 'Must be at least the time step',
        });
      }
      if (n.max_time_s / n.dt_s > MAX_STEPS) {
        ctx.addIssue({
          code: 'custom',
          path: ['max_time_s'],
          message: `Time limit ÷ time step must be at most ${MAX_STEPS.toLocaleString('en-US')} steps`,
        });
      }
    }),
});
export type ScenarioRequest = z.infer<typeof ScenarioRequestSchema>;

// ---- Drafts ----

export function defaultDraft(system: UnitSystem = 'si'): ScenarioDraft {
  const values = Object.fromEntries(
    SCENARIO_FIELDS.map((f) => [f.key, formatNumber(fromSi(f.default, f.dimension, system))]),
  ) as Record<FieldKey, string>;
  return { system, values, dragModel: 'mach_table', atmosphere: 'isa' };
}

/** Re-expresses every parseable value in another unit system; anything else is kept as typed. */
export function convertDraft(draft: ScenarioDraft, system: UnitSystem): ScenarioDraft {
  if (system === draft.system) return draft;
  const values = { ...draft.values };
  for (const spec of SCENARIO_FIELDS) {
    const value = toFiniteNumber(values[spec.key]);
    if (value === undefined) continue;
    values[spec.key] = formatNumber(
      fromSi(toSi(value, spec.dimension, draft.system), spec.dimension, system),
    );
  }
  return { ...draft, system, values };
}

/** "between −90 and 90 °", "greater than 0 and at most 22,046.2 lb" (limits in display units). */
export function describeRange(spec: FieldSpec, system: UnitSystem): string {
  const { symbol } = unitFor(spec.dimension, system);
  const show = (si: number) =>
    Number(formatNumber(fromSi(si, spec.dimension, system))).toLocaleString('en-US', {
      maximumFractionDigits: 6,
    });
  const unit = symbol === '' ? '' : symbol === '°' ? '°' : ` ${symbol}`;
  const low = spec.minExclusive ? `greater than ${show(spec.min)}` : `at least ${show(spec.min)}`;
  const high = spec.maxExclusive ? `less than ${show(spec.max)}` : `at most ${show(spec.max)}`;
  if (!spec.minExclusive && !spec.maxExclusive)
    return `between ${show(spec.min)} and ${show(spec.max)}${unit}`;
  return `${low} and ${high}${unit}`;
}

export type FieldErrors = Partial<Record<FieldKey, string>>;

export type DraftResult =
  | { ok: true; request: ScenarioRequest }
  | { ok: false; fieldErrors: FieldErrors; formErrors: string[] };

function setPath(target: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let node = target;
  path.slice(0, -1).forEach((part) => {
    node[part] ??= {};
    node = node[part] as Record<string, unknown>;
  });
  const last = path.at(-1);
  if (last !== undefined) node[last] = value;
}

/** Turns the form's text into a request in SI units, or explains every problem by field. */
export function validateDraft(draft: ScenarioDraft): DraftResult {
  const fieldErrors: FieldErrors = {};
  const body: Record<string, unknown> = {};
  setPath(body, ['environment', 'atmosphere'], draft.atmosphere);
  if (draft.dragModel === 'constant') setPath(body, ['vehicle', 'drag', 'model'], 'constant');

  for (const spec of SCENARIO_FIELDS) {
    if (!isFieldActive(spec.key, draft)) continue;
    const text = draft.values[spec.key].trim();
    const value = toFiniteNumber(text);
    if (value === undefined) {
      fieldErrors[spec.key] = text === '' ? 'Required' : 'Must be a number';
      continue;
    }
    setPath(body, spec.key.split('.'), toSi(value, spec.dimension, draft.system));
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors, formErrors: [] };

  const parsed = ScenarioRequestSchema.safeParse(body);
  if (parsed.success) return { ok: true, request: parsed.data };
  const formErrors: string[] = [];
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.');
    if (!isFieldKey(key)) {
      formErrors.push(`${key}: ${issue.message}`);
    } else if (fieldErrors[key] === undefined) {
      fieldErrors[key] =
        issue.code === 'custom'
          ? issue.message
          : `Must be ${describeRange(fieldSpec(key), draft.system)}`;
    }
  }
  return { ok: false, fieldErrors, formErrors };
}

/** A problem the server reported, located by the path of the offending field. */
export interface ApiIssue {
  path: readonly (string | number)[];
  message: string;
}

/** Puts server-side validation errors on the matching form fields where there is one. */
const DRAG_TAGS = new Set<string | number>(['constant', 'mach_table']);

export function mapIssuesToFields(issues: readonly ApiIssue[]): {
  fieldErrors: FieldErrors;
  formErrors: string[];
} {
  const fieldErrors: FieldErrors = {};
  const formErrors: string[] = [];
  for (const issue of issues) {
    const key = issue.path
      // FastAPI prefixes 'body'; /stream nests the scenario; pydantic adds the tag of a
      // discriminated union (vehicle.drag.constant.cd).
      .filter(
        (p, i, all) =>
          p !== 'body' && p !== 'scenario' && !(all[i - 1] === 'drag' && DRAG_TAGS.has(p)),
      )
      .join('.');
    const message = issue.message.replace(/^Value error, /, '');
    if (isFieldKey(key)) fieldErrors[key] ??= message;
    else formErrors.push(key === '' ? message : `${key}: ${message}`);
  }
  return { fieldErrors, formErrors };
}
