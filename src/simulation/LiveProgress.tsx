import { formatDistance } from '../telemetry/format.ts';
import { cancelLive, stopLive } from './controller.ts';
import { eventLabel, formatSeconds } from './format.ts';
import { ErrorNotice } from './RunStatus.tsx';
import { useSimStore, type LiveState } from './store.ts';

function statusText(live: LiveState): string {
  switch (live.status) {
    case 'connecting':
      return live.retry === 0
        ? 'Connecting…'
        : `Reconnecting (attempt ${String(live.retry)} of ${String(live.maxRetries)})…`;
    case 'streaming':
      return 'Receiving samples';
    case 'reconnecting':
      return `Connection lost; retrying in ${((live.retryInMs ?? 0) / 1000).toFixed(1)} s (attempt ${String(live.retry)} of ${String(live.maxRetries)})`;
    case 'done':
      return 'Done';
    case 'failed':
      return 'Stopped by an error';
    case 'cancelled':
      return 'Cancelled';
  }
}

/** Connection state and progress of a live (WebSocket) run. */
export function LiveProgress() {
  const live = useSimStore((s) => s.live);
  if (!live) return null;

  const { header, rows } = live;
  const last = rows.at(-1);
  const column = (name: string) => (header ? header.columns.indexOf(name) : -1);
  const t = last?.[column('t_s')];
  const alt = last?.[column('alt_m')];
  const active =
    live.status === 'connecting' || live.status === 'streaming' || live.status === 'reconnecting';

  return (
    <section className="live-progress" aria-label="Live simulation">
      <h3>Live run</h3>
      <p className={`live-status live-${live.status}`} role="status">
        {statusText(live)}
      </p>
      <dl className="sim-summary">
        <div>
          <dt>Samples</dt>
          <dd>{rows.length.toLocaleString('en-US')}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{t === undefined ? '—' : formatSeconds(t)}</dd>
        </div>
        <div>
          <dt>Height</dt>
          <dd>{alt === undefined ? '—' : formatDistance(alt)}</dd>
        </div>
      </dl>
      {live.events.length > 0 && (
        <ol className="live-events" aria-label="Events so far">
          {live.events.map((event) => (
            <li key={`${event.name}-${String(event.t_s)}`}>
              {eventLabel(event.name)} at {formatSeconds(event.t_s)}, {formatDistance(event.alt_m)}
            </li>
          ))}
        </ol>
      )}
      {live.error && <ErrorNotice title="Live run failed" error={live.error} />}
      {active ? (
        <button type="button" onClick={cancelLive}>
          Cancel
        </button>
      ) : (
        <button type="button" onClick={stopLive}>
          Clear
        </button>
      )}
    </section>
  );
}
