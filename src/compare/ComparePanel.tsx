import { useMemo, useRef } from 'react';
import { useDashboardStore } from '../dashboard/store.ts';
import { desktopBridge } from '../desktop/bridge.ts';
import { formatValue, seriesInfo, type DisplayUnit } from '../flight/displayUnits.ts';
import { bare, formatDelta, unitLabel } from './format.ts';
import { useAppStore } from '../playback/store.ts';
import type { UnitSystem } from '../simulation/units.ts';
import { VEHICLE_COLORS } from '../trajectory/vehicleColors.ts';
import { addFileToComparison, addFromDesktopDialog, keepLoaded } from './actions.ts';
import { MAX_OVERLAYS, useCompareStore } from './store.ts';
import { COMPARED, delta, summarize, type Compared, type FlightSummary } from './summary.ts';

export const COMPARE_PANEL_ID = 'compare-panel';

const SECONDS: DisplayUnit = { symbol: 's', suffix: 's', scale: 1, digits: 1 };

const COLUMNS: Record<Compared, { label: string; unit: (s: UnitSystem) => DisplayUnit }> = {
  apogeeM: { label: 'Apogee', unit: (s) => seriesInfo('alt').units[s] },
  groundRangeM: { label: 'Ground range', unit: (s) => seriesInfo('groundRange').units[s] },
  flightTimeS: { label: 'Flight time', unit: () => SECONDS },
};

function SummaryCells({
  summary,
  reference,
  system,
}: {
  summary: FlightSummary;
  reference: FlightSummary | null;
  system: UnitSystem;
}) {
  const d = reference ? delta(summary, reference) : null;
  return COMPARED.map((key) => {
    const unit = bare(COLUMNS[key].unit(system));
    return (
      <td key={key}>
        {formatValue(summary[key], unit)}
        {d && <span className="delta">Δ {formatDelta(d[key], unit)}</span>}
      </td>
    );
  });
}

/** Other trajectories drawn with the loaded one, and how their headline numbers differ. */
export function ComparePanel() {
  const inputRef = useRef<HTMLInputElement>(null);
  const loaded = useAppStore((s) => s.loaded);
  const overlays = useCompareStore((s) => s.overlays);
  const notice = useCompareStore((s) => s.notice);
  const removeOverlay = useCompareStore((s) => s.removeOverlay);
  const setOpen = useCompareStore((s) => s.setOpen);
  const system = useDashboardStore((s) => s.unitSystem);
  const reference = useMemo(() => (loaded ? summarize(loaded.trajectory) : null), [loaded]);
  const full = overlays.length >= MAX_OVERLAYS;

  return (
    <aside
      id={COMPARE_PANEL_ID}
      className="scenario-panel compare-panel"
      aria-labelledby="compare-panel-title"
    >
      <header className="scenario-panel-header">
        <h2 id="compare-panel-title">Compare trajectories</h2>
        <button
          type="button"
          className="close-button"
          aria-label="Close comparison panel"
          onClick={() => {
            setOpen(false);
          }}
        >
          ×
        </button>
      </header>
      <p className="sim-note">
        Draw up to {MAX_OVERLAYS} other trajectories with the loaded one and compare apogee, ground
        range and flight time. Units follow the dashboard.
      </p>

      <div className="sim-actions">
        <button type="button" disabled={!loaded || full} onClick={keepLoaded}>
          Keep loaded trajectory
        </button>
        <button
          type="button"
          disabled={full}
          onClick={() => {
            const bridge = desktopBridge();
            if (bridge) void addFromDesktopDialog(bridge);
            else inputRef.current?.click();
          }}
        >
          Add file…
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.json"
          aria-label="Comparison file"
          hidden
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.value = '';
            if (file) void addFileToComparison(file);
          }}
        />
      </div>
      <p className="compare-notice" role="status">
        {notice}
      </p>

      {loaded && reference ? (
        <table className="delta-table">
          <caption>Δ: difference from the loaded trajectory</caption>
          <thead>
            <tr>
              <th scope="col">Trajectory</th>
              {COMPARED.map((key) => (
                <th key={key} scope="col">
                  {COLUMNS[key].label}
                  {unitLabel(COLUMNS[key].unit(system))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                <span
                  className="swatch"
                  style={{ background: VEHICLE_COLORS[loaded.trajectory.vehicle] }}
                  aria-hidden="true"
                />
                {loaded.trajectory.name} <span className="row-note">(loaded)</span>
              </th>
              <SummaryCells summary={reference} reference={null} system={system} />
            </tr>
            {overlays.map((overlay) => (
              <tr key={overlay.id}>
                <th scope="row">
                  <span
                    className="swatch"
                    style={{ background: overlay.color }}
                    aria-hidden="true"
                  />
                  {overlay.name}{' '}
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`Remove ${overlay.name} from the comparison`}
                    onClick={() => {
                      removeOverlay(overlay.id);
                    }}
                  >
                    Remove
                  </button>
                </th>
                <SummaryCells summary={overlay.summary} reference={reference} system={system} />
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="dashboard-empty">Load a trajectory to compare others with it.</p>
      )}
      {overlays.length === 0 && loaded && (
        <p className="sim-note">
          Tip: keep this trajectory, then load a sample, open a file or run a simulation; both stay
          on the globe.
        </p>
      )}
    </aside>
  );
}
