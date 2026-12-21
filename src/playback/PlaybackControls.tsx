import { CAMERA_MODES, useAppStore, type CameraMode } from './store.ts';
import { PLAYBACK_SPEEDS, formatDuration, formatMissionTime, formatUtcClock } from './timeline.ts';

const CAMERA_LABELS: Record<CameraMode, string> = {
  free: 'Free',
  follow: 'Follow',
  chase: 'Chase',
};

/** Play/pause, restart, timeline scrubber, speed, and camera mode for the loaded trajectory. */
export function PlaybackControls() {
  const loaded = useAppStore((s) => s.loaded);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const speed = useAppStore((s) => s.speed);
  const currentTime = useAppStore((s) => s.currentTime);
  const cameraMode = useAppStore((s) => s.cameraMode);
  const togglePlay = useAppStore((s) => s.togglePlay);
  const seek = useAppStore((s) => s.seek);
  const setSpeed = useAppStore((s) => s.setSpeed);
  const setCameraMode = useAppStore((s) => s.setCameraMode);

  if (!loaded) return null;
  const { trajectory, start, end } = loaded;
  const missionTime = formatMissionTime(currentTime, start);

  return (
    <section className="playback" aria-label="Playback controls">
      <div className="playback-row">
        <button type="button" className="play-button" onClick={togglePlay}>
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => {
            seek(start);
          }}
        >
          Restart
        </button>
        <input
          className="scrubber"
          type="range"
          aria-label="Playback position"
          aria-valuetext={missionTime}
          min={start}
          max={end}
          step="any"
          value={currentTime}
          onChange={(event) => {
            seek(Number(event.currentTarget.value));
          }}
        />
        <output className="mission-time" aria-label="Mission time">
          {missionTime} / {formatDuration(end - start)}
        </output>
      </div>

      <div className="playback-row playback-options">
        <label>
          Speed{' '}
          <select
            value={String(speed)}
            onChange={(event) => {
              setSpeed(Number(event.currentTarget.value));
            }}
          >
            {PLAYBACK_SPEEDS.map((option) => (
              <option key={option} value={String(option)}>
                {option}×
              </option>
            ))}
          </select>
        </label>

        <fieldset className="camera-modes">
          <legend>Camera</legend>
          {CAMERA_MODES.map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="camera-mode"
                value={mode}
                checked={cameraMode === mode}
                onChange={() => {
                  setCameraMode(mode);
                }}
              />
              {CAMERA_LABELS[mode]}
            </label>
          ))}
        </fieldset>

        <p className="trajectory-summary">
          <strong>{trajectory.name}</strong> · {trajectory.samples.length.toLocaleString('en-US')}{' '}
          samples · UTC {formatUtcClock(trajectory.epoch, currentTime)}
        </p>
      </div>
    </section>
  );
}
