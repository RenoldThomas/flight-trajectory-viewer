import { useAppStore } from '../playback/store.ts';
import { LoadErrorList } from '../trajectory/LoadErrorList.tsx';

/** Shows why the last file was rejected, or warnings about the loaded one. */
export function LoadStatus() {
  const failure = useAppStore((s) => s.loadFailure);
  const warnings = useAppStore((s) => s.loaded?.warnings);
  const dismiss = useAppStore((s) => s.dismissLoadFailure);
  const pending = useAppStore((s) => s.pendingLoad);

  if (pending) {
    return (
      <div className="load-status" role="status">
        Reading {pending}…
      </div>
    );
  }

  if (failure) {
    return (
      <div className="load-status">
        <LoadErrorList fileName={failure.fileName} errors={failure.errors} />
        <button type="button" className="dismiss" onClick={dismiss}>
          Dismiss
        </button>
      </div>
    );
  }

  if (warnings && warnings.length > 0) {
    return (
      <div className="load-status load-warnings" role="status">
        <ul>
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </div>
    );
  }

  return null;
}
