import { SERIES, formatValue, type UnitSystem } from '../flight/displayUnits.ts';
import { valueAt, type FlightData } from '../flight/flightData.ts';
import { formatMissionTime } from '../playback/timeline.ts';

interface TelemetryReadoutProps {
  data: FlightData;
  /** Playback time (s since the epoch). */
  time: number;
  start: number;
  unitSystem: UnitSystem;
}

/**
 * Values at the playback cursor, interpolated between samples. Deliberately not a live
 * region: it changes every frame during playback and would flood a screen reader.
 */
export function TelemetryReadout({ data, time, start, unitSystem }: TelemetryReadoutProps) {
  return (
    <section className="telemetry" aria-labelledby="telemetry-title">
      <h3 id="telemetry-title">
        Telemetry <span className="telemetry-time">{formatMissionTime(time, start)}</span>
      </h3>
      <dl>
        {SERIES.map((info) => (
          <div key={info.key}>
            <dt>{info.title.replace(/ \(.*\)$/, '')}</dt>
            <dd>{formatValue(valueAt(data, data[info.key], time), info.units[unitSystem])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
