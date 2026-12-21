import { useEffect } from 'react';
import { checkService } from './controller.ts';
import { errorHelp, summaryRows } from './format.ts';
import { useSimStore } from './store.ts';
import type { SimError } from './api.ts';
import type { Summary } from './api.ts';

export function ServiceStatus({ url }: { url: string }) {
  const service = useSimStore((s) => s.service);

  useEffect(() => {
    if (service.status === 'unknown') void checkService();
  }, [service.status]);

  const text =
    service.status === 'online'
      ? `Online (v${service.version})`
      : service.status === 'offline'
        ? 'Not reachable'
        : 'Checking…';
  return (
    <p className={`service-status service-${service.status}`}>
      <span className="service-dot" aria-hidden="true" />
      Service at <code>{url}</code>: {text}{' '}
      {service.status !== 'checking' && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            void checkService();
          }}
        >
          Check again
        </button>
      )}
    </p>
  );
}

export function ErrorNotice({ title, error }: { title: string; error: SimError }) {
  const help = errorHelp(error);
  return (
    <div className="sim-error" role="alert">
      <p className="sim-error-title">{title}</p>
      <p>{error.message}</p>
      {help && <p className="sim-error-help">{help}</p>}
    </div>
  );
}

export function SummaryList({ summary }: { summary: Summary }) {
  return (
    <dl className="sim-summary">
      {summaryRows(summary).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Result of the last POST /simulate (or a finished live run). */
export function RunStatus() {
  const run = useSimStore((s) => s.run);
  if (run.status === 'running') {
    return (
      <p className="sim-running" role="status">
        Simulating…
      </p>
    );
  }
  if (run.status === 'failed') return <ErrorNotice title="Simulation failed" error={run.error} />;
  if (run.status === 'succeeded') {
    return (
      <section className="sim-result" aria-label="Simulation result">
        <h3>Result</h3>
        <SummaryList summary={run.result.summary} />
        <p className="sim-note">Loaded on the globe; use the playback controls to replay it.</p>
      </section>
    );
  }
  return null;
}
