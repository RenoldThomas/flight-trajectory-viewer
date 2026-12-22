import { useRef } from 'react';
import { desktopBridge, openWithDesktopDialog } from '../desktop/bridge.ts';
import { useAppStore } from '../playback/store.ts';
import { loadSample, loadTrajectoryFile } from './loadTrajectory.ts';
import { SAMPLES } from './samples.ts';

/** Sample picker and "Open file" button. Drag-and-drop is handled by <DropZone>. */
export function TrajectoryLoader() {
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceName = useAppStore((s) => s.loaded?.sourceName);
  const activeSample = SAMPLES.find((s) => s.fileName === sourceName)?.id ?? '';

  return (
    <div className="loader">
      <label>
        Sample{' '}
        <select
          value={activeSample}
          onChange={(event) => {
            loadSample(event.currentTarget.value);
          }}
        >
          <option value="" disabled>
            Choose…
          </option>
          {SAMPLES.map((sample) => (
            <option key={sample.id} value={sample.id}>
              {sample.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => {
          // The desktop app uses its native dialog through the preload bridge.
          const bridge = desktopBridge();
          if (bridge) void openWithDesktopDialog(bridge);
          else inputRef.current?.click();
        }}
      >
        Open file…
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.json"
        aria-label="Trajectory file"
        hidden
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          // Reset so choosing the same file again still fires a change event.
          input.value = '';
          if (file) void loadTrajectoryFile(file);
        }}
      />
      <span className="loader-hint">or drop a .csv / .json file on the globe</span>
    </div>
  );
}
