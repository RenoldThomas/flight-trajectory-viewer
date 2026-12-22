import { useId } from 'react';
import { formatValue, seriesInfo, type DisplayUnit } from '../flight/displayUnits.ts';
import { bare, unitLabel } from '../compare/format.ts';
import type { EnsembleResult, SpreadQuantity } from './api.ts';
import { cancelEnsemble, runEnsemble } from './controller.ts';
import { ENSEMBLE_FIELDS, type EnsembleFieldSpec } from './ensembleDraft.ts';
import { ErrorNotice } from './RunStatus.tsx';
import { useSimStore } from './store.ts';
import type { UnitSystem } from './units.ts';

const SECONDS: DisplayUnit = { symbol: 's', suffix: 's', scale: 1, digits: 1 };

const ROWS: { quantity: SpreadQuantity; label: string; unit: (s: UnitSystem) => DisplayUnit }[] = [
  { quantity: 'apogee_m', label: 'Apogee', unit: (s) => seriesInfo('alt').units[s] },
  {
    quantity: 'ground_range_m',
    label: 'Ground range',
    unit: (s) => seriesInfo('groundRange').units[s],
  },
  { quantity: 'flight_time_s', label: 'Flight time', unit: () => SECONDS },
  {
    quantity: 'max_q_pa',
    label: 'Max dynamic pressure',
    unit: (s) => seriesInfo('dynamicPressure').units[s],
  },
];

function EnsembleField({ spec }: { spec: EnsembleFieldSpec }) {
  const id = useId();
  const value = useSimStore((s) => s.ensembleDraft[spec.key]);
  const error = useSimStore((s) => s.ensembleErrors[spec.key]);
  const setValue = useSimStore((s) => s.setEnsembleValue);
  const range = `${String(spec.min)} to ${spec.max.toLocaleString('en-US')}`;
  return (
    <div className="field">
      <label htmlFor={id}>{spec.label}</label>
      <div className="field-input">
        <input
          id={id}
          type="text"
          inputMode={spec.integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
          onChange={(event) => {
            setValue(spec.key, event.currentTarget.value);
          }}
        />
        {spec.unit !== '' && <span className="field-unit">{spec.unit}</span>}
      </div>
      <small id={`${id}-hint`} className="field-hint">
        {spec.hint ? `${spec.hint}; ${range}` : range.charAt(0).toUpperCase() + range.slice(1)}
      </small>
      {error && (
        <small id={`${id}-error`} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}

export function SpreadTable({ result, system }: { result: EnsembleResult; system: UnitSystem }) {
  const flown = result.runs.filter((r) => r.summary !== null).length;
  const failed = result.runs.length - flown;
  return (
    <table className="spread-table">
      <caption>
        Spread over {flown} runs
        {failed > 0 && ` (${String(failed)} could not fly)`}
      </caption>
      <thead>
        <tr>
          <th scope="col">Quantity</th>
          <th scope="col">Nominal</th>
          <th scope="col">Median</th>
          <th scope="col">5th–95th %ile</th>
          <th scope="col">SD</th>
        </tr>
      </thead>
      <tbody>
        {ROWS.map(({ quantity, label, unit }) => {
          const u = bare(unit(system));
          const spread = result.spread[quantity];
          const nominal = result.nominal.summary?.[quantity] ?? null;
          return (
            <tr key={quantity}>
              <th scope="row">
                {label}
                {unitLabel(unit(system))}
              </th>
              <td>{nominal === null ? '—' : formatValue(nominal, u)}</td>
              <td>{spread ? formatValue(spread.p50, u) : '—'}</td>
              <td>{spread ? `${formatValue(spread.p5, u)}–${formatValue(spread.p95, u)}` : '—'}</td>
              <td>{spread ? formatValue(spread.sd, u) : '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * Flies the scenario many times with perturbed drag, thrust and wind, and shows how much the
 * flight spreads. A sensitivity view; it reports flight quantities only.
 */
export function EnsembleSection() {
  const ensemble = useSimStore((s) => s.ensemble);
  const system = useSimStore((s) => s.draft.system);
  const clearEnsemble = useSimStore((s) => s.clearEnsemble);

  return (
    <section className="ensemble" aria-labelledby="ensemble-title">
      <h3 id="ensemble-title">Ensemble</h3>
      <p className="sim-note">
        Flies this scenario many times with random changes to drag, thrust and wind, to show how
        much apogee, range and flight time spread. Every run is drawn on the globe.
      </p>
      <form
        noValidate
        aria-label="Ensemble settings"
        onSubmit={(event) => {
          event.preventDefault();
          void runEnsemble();
        }}
      >
        <div className="field-group">
          {ENSEMBLE_FIELDS.map((spec) => (
            <EnsembleField key={spec.key} spec={spec} />
          ))}
        </div>
        <div className="sim-actions">
          <button type="submit" disabled={ensemble.status === 'running'}>
            Run ensemble
          </button>
          {ensemble.status === 'running' && (
            <button type="button" onClick={cancelEnsemble}>
              Cancel
            </button>
          )}
          {ensemble.status === 'succeeded' && (
            <button type="button" className="link-button" onClick={clearEnsemble}>
              Clear from globe
            </button>
          )}
        </div>
      </form>

      {ensemble.status === 'running' && (
        <p className="sim-running" role="status">
          Flying {ensemble.runs} runs…
        </p>
      )}
      {ensemble.status === 'failed' && (
        <>
          <ErrorNotice title="Ensemble failed" error={ensemble.error} />
          {ensemble.messages.length > 0 && (
            <ul className="form-errors">
              {ensemble.messages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {ensemble.status === 'succeeded' && (
        <section aria-label="Ensemble result">
          <SpreadTable result={ensemble.result} system={system} />
        </section>
      )}
    </section>
  );
}
