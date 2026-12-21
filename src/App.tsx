import { useEffect } from 'react';
import { GlobeViewer } from './globe/GlobeViewer.tsx';
import { TrajectoryScene } from './globe/TrajectoryScene.tsx';
import { DropZone } from './loading/DropZone.tsx';
import { LoadStatus } from './loading/LoadStatus.tsx';
import { TrajectoryLoader } from './loading/TrajectoryLoader.tsx';
import { loadSample, loadTrajectoryFile } from './loading/loadTrajectory.ts';
import { DEFAULT_SAMPLE_ID } from './loading/samples.ts';
import { PlaybackControls } from './playback/PlaybackControls.tsx';
import { useAppStore } from './playback/store.ts';
import { LaunchSiteReadout } from './telemetry/LaunchSiteReadout.tsx';

export function App() {
  useEffect(() => {
    // Show something immediately; StrictMode's second run finds a trajectory already loaded.
    if (!useAppStore.getState().loaded) loadSample(DEFAULT_SAMPLE_ID);
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>Flight Trajectory Viewer</h1>
        <TrajectoryLoader />
      </header>
      <DropZone
        onFile={(file) => {
          void loadTrajectoryFile(file);
        }}
      >
        <main className="app-main">
          <GlobeViewer ionToken={import.meta.env.VITE_CESIUM_ION_TOKEN}>
            <TrajectoryScene />
          </GlobeViewer>
          <LoadStatus />
          <LaunchSiteReadout />
        </main>
      </DropZone>
      <PlaybackControls />
    </div>
  );
}
