import { useMemo } from 'react';
import { decimateMinMax } from '../flight/decimate.ts';
import { SERIES, formatValue, type SeriesInfo, type UnitSystem } from '../flight/displayUnits.ts';
import { deriveEvents, type FlightEvent } from '../flight/events.ts';
import { exportFileName, flightDataToCsv } from '../flight/exportCsv.ts';
import type { FlightData } from '../flight/flightData.ts';
import { useAppStore, type LoadedTrajectory } from '../playback/store.ts';
import { formatMissionTime } from '../playback/timeline.ts';
import { downloadText } from './download.ts';
import { useDashboardStore } from './store.ts';
import { TelemetryReadout } from './TelemetryReadout.tsx';
import { TimeChart } from './TimeChart.tsx';
import { useFlightData } from './useFlightData.ts';

export const DASHBOARD_ID = 'dashboard';
/** Points per chart after decimation: about two per pixel of a wide chart. */
export const MAX_CHART_POINTS = 2000;

function seekMissionTime(missionTime: number): void {
  const { loaded, seek } = useAppStore.getState();
  if (loaded) seek(loaded.start + missionTime);
}

interface Range {
  min: number;
  max: number;
}

/** Smallest and largest finite value. A full scan, so it runs once per data set, not per frame. */
function rangeOf(values: Float64Array): Range {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

function describeRange({ min, max }: Range, info: SeriesInfo, system: UnitSystem): string {
  const unit = info.units[system];
  return Number.isFinite(min)
    ? `from ${formatValue(min, unit)} to ${formatValue(max, unit)}`
    : 'no values';
}

/** The event markers as text: readable without the charts, and a way to jump to each. */
function EventList({ events, start }: { events: readonly FlightEvent[]; start: number }) {
  if (events.length === 0) return null;
  return (
    <section className="dashboard-events" aria-labelledby="dashboard-events-title">
      <h3 id="dashboard-events-title">Events</h3>
      <ul>
        {events.map((event) => (
          <li key={`${event.name}-${String(event.t)}`}>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                seekMissionTime(event.t - start);
              }}
            >
              {event.label}
            </button>{' '}
            <span className="telemetry-time">{formatMissionTime(event.t, start)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UnitToggle() {
  const unitSystem = useDashboardStore((s) => s.unitSystem);
  const setUnitSystem = useDashboardStore((s) => s.setUnitSystem);
  return (
    <fieldset className="unit-system">
      <legend>Units</legend>
      {(['si', 'imperial'] as const).map((system) => (
        <label key={system}>
          <input
            type="radio"
            name="dashboard-units"
            value={system}
            checked={unitSystem === system}
            onChange={() => {
              setUnitSystem(system);
            }}
          />
          {system === 'si' ? 'SI' : 'Imperial'}
        </label>
      ))}
    </fieldset>
  );
}

function Charts({ loaded }: { loaded: LoadedTrajectory }) {
  const data = useFlightData(loaded.trajectory);
  if (!data) {
    return (
      <p className="dashboard-empty" role="status">
        Computing flight data…
      </p>
    );
  }
  return <ChartsFor loaded={loaded} data={data} />;
}

function ChartsFor({ loaded, data }: { loaded: LoadedTrajectory; data: FlightData }) {
  const unitSystem = useDashboardStore((s) => s.unitSystem);
  const currentTime = useAppStore((s) => s.currentTime);
  const { trajectory, start } = loaded;

  const missionTime = useMemo(() => data.t.map((t) => t - start), [data, start]);
  const events = useMemo(() => loaded.events ?? deriveEvents(data), [loaded.events, data]);
  const markers = useMemo(
    () => events.map((e) => ({ x: e.t - start, label: e.label })),
    [events, start],
  );
  const series = useMemo(
    () =>
      SERIES.map((info) => ({
        info,
        range: rangeOf(data[info.key]),
        ...decimateMinMax(missionTime, data[info.key], MAX_CHART_POINTS),
      })),
    [data, missionTime],
  );

  const exportCsv = () => {
    downloadText(
      exportFileName(trajectory.name),
      flightDataToCsv(trajectory, data, unitSystem, loaded.sourceName),
      'text/csv',
    );
  };

  return (
    <div className="dashboard-body">
      <div className="dashboard-side">
        <TelemetryReadout data={data} time={currentTime} start={start} unitSystem={unitSystem} />
        <div className="dashboard-actions">
          <UnitToggle />
          <button type="button" onClick={exportCsv}>
            Export CSV
          </button>
        </div>
        <EventList events={events} start={start} />
        <p className="dashboard-note">
          {data.velocitySource === 'derived' && 'Velocity is differentiated from position. '}
          Mach and dynamic pressure assume still air (USSA-1976); acceleration is the specific force
          (what an accelerometer reads).{' '}
          {loaded.events === null
            ? 'Events are read off the data (apogee, max q).'
            : 'Events are the simulator’s.'}{' '}
          Click a chart to jump there.
        </p>
      </div>
      <div className="chart-grid">
        {series.map(({ info, range, x, y }) => (
          <TimeChart
            key={info.key}
            title={info.title}
            unit={info.units[unitSystem]}
            x={x}
            y={y}
            markers={markers}
            cursor={currentTime - start}
            onSeek={seekMissionTime}
            description={describeRange(range, info, unitSystem)}
          />
        ))}
      </div>
    </div>
  );
}

/** Engineering dashboard: charts synced to the playback cursor, readout, units, export. */
export function Dashboard() {
  const loaded = useAppStore((s) => s.loaded);
  return (
    <section id={DASHBOARD_ID} className="dashboard" aria-labelledby="dashboard-title">
      <h2 id="dashboard-title" className="visually-hidden">
        Flight dashboard
      </h2>
      {loaded ? (
        <Charts key={loaded.id} loaded={loaded} />
      ) : (
        <p className="dashboard-empty">Charts appear when a trajectory is loaded.</p>
      )}
    </section>
  );
}
