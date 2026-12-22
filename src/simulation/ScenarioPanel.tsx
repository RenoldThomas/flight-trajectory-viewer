import { SIM_API_URL } from './api.ts';
import { runSimulation, startLive } from './controller.ts';
import { EnsembleSection } from './EnsembleSection.tsx';
import { LiveProgress } from './LiveProgress.tsx';
import { NumberField } from './NumberField.tsx';
import { RunStatus, ServiceStatus } from './RunStatus.tsx';
import {
  GROUPS,
  SCENARIO_FIELDS,
  isFieldActive,
  type Atmosphere,
  type DragModel,
} from './scenario.ts';
import { REALTIME_FACTORS, useSimStore } from './store.ts';
import type { UnitSystem } from './units.ts';

export const SCENARIO_PANEL_ID = 'scenario-panel';

const paceLabel = (factor: number | null) =>
  factor === null ? 'As fast as possible' : `${String(factor)}× real time`;

/** Form for a simulation scenario, plus the state of the last run. */
export function ScenarioPanel() {
  const draft = useSimStore((s) => s.draft);
  const fieldErrors = useSimStore((s) => s.fieldErrors);
  const formErrors = useSimStore((s) => s.formErrors);
  const realtimeFactor = useSimStore((s) => s.realtimeFactor);
  const running = useSimStore((s) => s.run.status === 'running');
  const setValue = useSimStore((s) => s.setValue);
  const setDragModel = useSimStore((s) => s.setDragModel);
  const setAtmosphere = useSimStore((s) => s.setAtmosphere);
  const setUnitSystem = useSimStore((s) => s.setUnitSystem);
  const setRealtimeFactor = useSimStore((s) => s.setRealtimeFactor);
  const resetDraft = useSimStore((s) => s.resetDraft);
  const setPanelOpen = useSimStore((s) => s.setPanelOpen);

  return (
    <aside id={SCENARIO_PANEL_ID} className="scenario-panel" aria-labelledby="scenario-panel-title">
      <header className="scenario-panel-header">
        <h2 id="scenario-panel-title">Simulate a flight</h2>
        <button
          type="button"
          className="close-button"
          aria-label="Close simulation panel"
          onClick={() => {
            setPanelOpen(false);
          }}
        >
          ×
        </button>
      </header>
      <p className="sim-note">
        Point-mass model of a generic vehicle; see docs/simulation.md for what it leaves out.
      </p>
      <ServiceStatus url={SIM_API_URL} />

      <form
        noValidate
        aria-label="Scenario"
        onSubmit={(event) => {
          event.preventDefault();
          void runSimulation();
        }}
      >
        <fieldset className="unit-system">
          <legend>Units</legend>
          {(['si', 'imperial'] as const satisfies readonly UnitSystem[]).map((system) => (
            <label key={system}>
              <input
                type="radio"
                name="unit-system"
                value={system}
                checked={draft.system === system}
                onChange={() => {
                  setUnitSystem(system);
                }}
              />
              {system === 'si' ? 'SI' : 'Imperial'}
            </label>
          ))}
        </fieldset>

        {GROUPS.map((group) => (
          <fieldset key={group.id} className="field-group">
            <legend>{group.label}</legend>
            {group.id === 'vehicle' && (
              <label className="select-field">
                Drag model
                <select
                  value={draft.dragModel}
                  onChange={(event) => {
                    setDragModel(event.currentTarget.value as DragModel);
                  }}
                >
                  <option value="mach_table">Cd vs Mach table (default)</option>
                  <option value="constant">Constant Cd</option>
                </select>
              </label>
            )}
            {group.id === 'environment' && (
              <label className="select-field">
                Atmosphere
                <select
                  value={draft.atmosphere}
                  onChange={(event) => {
                    setAtmosphere(event.currentTarget.value as Atmosphere);
                  }}
                >
                  <option value="isa">1976 standard atmosphere</option>
                  <option value="vacuum">Vacuum (no drag or wind)</option>
                </select>
              </label>
            )}
            {SCENARIO_FIELDS.filter((f) => f.group === group.id && isFieldActive(f.key, draft)).map(
              (f) => (
                <NumberField
                  key={f.key}
                  fieldKey={f.key}
                  value={draft.values[f.key]}
                  system={draft.system}
                  error={fieldErrors[f.key]}
                  onChange={setValue}
                />
              ),
            )}
          </fieldset>
        ))}

        {formErrors.length > 0 && (
          <ul className="form-errors" role="alert">
            {formErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}

        <div className="sim-actions">
          <button type="submit" className="primary" disabled={running}>
            Run
          </button>
          <button type="button" onClick={startLive}>
            Run live
          </button>
          <label className="select-field inline">
            Live pace
            <select
              value={realtimeFactor === null ? 'max' : String(realtimeFactor)}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setRealtimeFactor(value === 'max' ? null : Number(value));
              }}
            >
              {REALTIME_FACTORS.map((factor) => (
                <option key={String(factor)} value={factor === null ? 'max' : String(factor)}>
                  {paceLabel(factor)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="link-button" onClick={resetDraft}>
            Reset to defaults
          </button>
        </div>
      </form>

      <RunStatus />
      <LiveProgress />
      <EnsembleSection />
    </aside>
  );
}
