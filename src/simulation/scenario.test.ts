import { describe, expect, it } from 'vitest';
import {
  SCENARIO_FIELDS,
  convertDraft,
  defaultDraft,
  describeRange,
  fieldSpec,
  mapIssuesToFields,
  validateDraft,
  type ScenarioDraft,
} from './scenario.ts';
import { KG_PER_LB, N_PER_LBF } from './units.ts';

const withValues = (
  values: Partial<ScenarioDraft['values']>,
  base = defaultDraft(),
): ScenarioDraft => ({
  ...base,
  values: { ...base.values, ...values },
});

describe('scenario drafts', () => {
  it('turns the defaults into the server defaults', () => {
    const result = validateDraft(defaultDraft());
    expect(result).toEqual({
      ok: true,
      request: {
        launch: {
          lat_deg: 37.8402,
          lon_deg: -75.4788,
          alt_m: 0,
          elevation_deg: 85,
          azimuth_deg: 110,
          rail_length_m: 6,
        },
        vehicle: {
          dry_mass_kg: 20,
          propellant_mass_kg: 35,
          thrust_n: 3500,
          burn_time_s: 28,
          reference_area_m2: 0.0177,
        },
        environment: { atmosphere: 'isa', wind_mps: { e: 0, n: 0, u: 0 } },
        numerics: { dt_s: 0.02, output_interval_s: 0.5, max_time_s: 1800 },
      },
    });
  });

  it('sends a constant drag coefficient only when that model is chosen', () => {
    const draft = { ...withValues({ 'vehicle.drag.cd': '0.6' }), dragModel: 'constant' as const };
    const result = validateDraft(draft);
    expect(result.ok && result.request.vehicle.drag).toEqual({ model: 'constant', cd: 0.6 });
    // With the Mach table, an invalid Cd is not even looked at.
    expect(validateDraft(withValues({ 'vehicle.drag.cd': 'oops' })).ok).toBe(true);
  });

  it('reports text that is not a number, and empty fields', () => {
    const result = validateDraft(withValues({ 'launch.lat_deg': '12a', 'vehicle.thrust_n': ' ' }));
    expect(result).toEqual({
      ok: false,
      fieldErrors: { 'launch.lat_deg': 'Must be a number', 'vehicle.thrust_n': 'Required' },
      formErrors: [],
    });
  });

  it('reports out-of-range values with limits in the units on screen', () => {
    const si = validateDraft(withValues({ 'launch.lat_deg': '91', 'vehicle.dry_mass_kg': '0' }));
    expect(!si.ok && si.fieldErrors).toEqual({
      'launch.lat_deg': 'Must be between -90 and 90°',
      'vehicle.dry_mass_kg': 'Must be greater than 0 and at most 10,000 kg',
    });

    const imperial = validateDraft(
      withValues({ 'launch.alt_m': '30000' }, defaultDraft('imperial')),
    );
    expect(!imperial.ok && imperial.fieldErrors).toEqual({
      'launch.alt_m': 'Must be between -1,640.42 and 29,527.6 ft',
    });
  });

  it('checks the numerics against each other', () => {
    const result = validateDraft(
      withValues({ 'numerics.dt_s': '0.5', 'numerics.output_interval_s': '0.1' }),
    );
    expect(!result.ok && result.fieldErrors).toEqual({
      'numerics.output_interval_s': 'Must be at least the time step',
    });
    const tooMany = validateDraft(
      withValues({ 'numerics.dt_s': '0.001', 'numerics.max_time_s': '3000' }),
    );
    expect(!tooMany.ok && tooMany.fieldErrors['numerics.max_time_s']).toMatch(/2,000,000 steps/);
  });

  it('accepts imperial input and sends SI', () => {
    const draft = withValues(
      { 'vehicle.dry_mass_kg': '44.0925', 'vehicle.thrust_n': '786.83', 'launch.alt_m': '100' },
      defaultDraft('imperial'),
    );
    const result = validateDraft(draft);
    if (!result.ok) throw new Error(JSON.stringify(result));
    expect(result.request.vehicle.dry_mass_kg).toBeCloseTo(44.0925 * KG_PER_LB, 9);
    expect(result.request.vehicle.thrust_n).toBeCloseTo(786.83 * N_PER_LBF, 9);
    expect(result.request.launch.alt_m).toBeCloseTo(30.48, 9);
  });

  it('converts typed values when the unit system changes, keeping unparseable text', () => {
    const imperial = convertDraft(withValues({ 'launch.lat_deg': 'n/a' }), 'imperial');
    expect(imperial.values['vehicle.dry_mass_kg']).toBe('44.0925');
    expect(imperial.values['vehicle.thrust_n']).toBe('786.831');
    expect(imperial.values['vehicle.reference_area_m2']).toBe('0.190521');
    expect(imperial.values['launch.lat_deg']).toBe('n/a');
    expect(imperial.values['numerics.dt_s']).toBe('0.02');
    const back = convertDraft(imperial, 'si');
    expect(back.values['vehicle.dry_mass_kg']).toBe('20');
    expect(back.values['vehicle.thrust_n']).toBe('3500');
  });

  it('describes exclusive limits', () => {
    expect(describeRange(fieldSpec('launch.azimuth_deg'), 'si')).toBe(
      'at least 0 and less than 360°',
    );
    expect(describeRange(fieldSpec('vehicle.drag.cd'), 'si')).toBe('between 0 and 5');
  });

  it('has a default inside every limit', () => {
    for (const spec of SCENARIO_FIELDS) {
      const s = spec as (typeof SCENARIO_FIELDS)[number] & {
        minExclusive?: boolean;
        maxExclusive?: boolean;
      };
      expect(s.minExclusive ? s.default > s.min : s.default >= s.min, s.key).toBe(true);
      expect(s.maxExclusive ? s.default < s.max : s.default <= s.max, s.key).toBe(true);
    }
  });
});

describe('server validation errors', () => {
  it('maps FastAPI and /stream locations onto form fields', () => {
    // Shapes copied from real responses of the service.
    expect(
      mapIssuesToFields([
        {
          path: ['body', 'vehicle', 'drag', 'constant', 'cd'],
          message: 'Input should be less than or equal to 5',
        },
        {
          path: ['scenario', 'launch', 'lat_deg'],
          message: 'Input should be less than or equal to 90',
        },
        {
          path: ['body', 'numerics'],
          message: 'Value error, output_interval_s must be at least dt_s',
        },
        { path: [], message: 'The vehicle never left the launch rail' },
      ]),
    ).toEqual({
      fieldErrors: {
        'vehicle.drag.cd': 'Input should be less than or equal to 5',
        'launch.lat_deg': 'Input should be less than or equal to 90',
      },
      formErrors: [
        'numerics: output_interval_s must be at least dt_s',
        'The vehicle never left the launch rail',
      ],
    });
  });
});
