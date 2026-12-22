import { useEffect } from 'react';
import { COMPARE_PANEL_ID, ComparePanel } from './compare/ComparePanel.tsx';
import { useCompareStore } from './compare/store.ts';
import { DASHBOARD_ID, Dashboard } from './dashboard/Dashboard.tsx';
import { useDashboardStore } from './dashboard/store.ts';
import { desktopBridge, openWithDesktopDialog } from './desktop/bridge.ts';
import { ErrorBoundary } from './errors/ErrorBoundary.tsx';
import { GlobeViewer } from './globe/GlobeViewer.tsx';
import { LiveScene } from './globe/LiveScene.tsx';
import { OverlayScene } from './globe/OverlayScene.tsx';
import { TrajectoryScene } from './globe/TrajectoryScene.tsx';
import { DropZone } from './loading/DropZone.tsx';
import { LoadStatus } from './loading/LoadStatus.tsx';
import { TrajectoryLoader } from './loading/TrajectoryLoader.tsx';
import { loadSample, loadTrajectoryFile } from './loading/loadTrajectory.ts';
import { DEFAULT_SAMPLE_ID } from './loading/samples.ts';
import { PlaybackControls } from './playback/PlaybackControls.tsx';
import { useAppStore } from './playback/store.ts';
import { SCENARIO_PANEL_ID, ScenarioPanel } from './simulation/ScenarioPanel.tsx';
import { useSimStore } from './simulation/store.ts';
import { LaunchSiteReadout } from './telemetry/LaunchSiteReadout.tsx';

export function App() {
  const panelOpen = useSimStore((s) => s.panelOpen);
  const setPanelOpen = useSimStore((s) => s.setPanelOpen);
  const liveActive = useSimStore((s) => s.live !== null);
  const dashboardOpen = useDashboardStore((s) => s.open);
  const setDashboardOpen = useDashboardStore((s) => s.setOpen);
  const compareOpen = useCompareStore((s) => s.open);
  const setCompareOpen = useCompareStore((s) => s.setOpen);

  useEffect(() => {
    // Show something immediately; StrictMode's second run finds a trajectory already loaded.
    if (!useAppStore.getState().loaded) loadSample(DEFAULT_SAMPLE_ID);
  }, []);

  useEffect(() => {
    // Desktop app: File ▸ Open Trajectory… (⌘O) asks the page to open its dialog.
    const bridge = desktopBridge();
    return bridge?.onOpenTrajectoryRequest(() => {
      void openWithDesktopDialog(bridge);
    });
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>Flight Trajectory Viewer</h1>
        <div className="header-actions">
          <TrajectoryLoader />
          <button
            type="button"
            aria-expanded={dashboardOpen}
            aria-controls={DASHBOARD_ID}
            onClick={() => {
              setDashboardOpen(!dashboardOpen);
            }}
          >
            Dashboard
          </button>
          {/* The two side panels share one place: opening one closes the other. */}
          <button
            type="button"
            aria-expanded={compareOpen}
            aria-controls={COMPARE_PANEL_ID}
            onClick={() => {
              setCompareOpen(!compareOpen);
              if (!compareOpen) setPanelOpen(false);
            }}
          >
            Compare
          </button>
          <button
            type="button"
            aria-expanded={panelOpen}
            aria-controls={SCENARIO_PANEL_ID}
            onClick={() => {
              setPanelOpen(!panelOpen);
              if (!panelOpen) setCompareOpen(false);
            }}
          >
            Simulate…
          </button>
        </div>
      </header>
      <DropZone
        onFile={(file) => {
          void loadTrajectoryFile(file);
        }}
      >
        <div className="workspace">
          <main className="app-main">
            <ErrorBoundary
              name="The 3D globe"
              className="globe-error"
              hint="The globe needs WebGL. The dashboard, playback and file loading still work."
            >
              <GlobeViewer ionToken={import.meta.env.VITE_CESIUM_ION_TOKEN}>
                {liveActive ? <LiveScene /> : <TrajectoryScene />}
                <OverlayScene />
              </GlobeViewer>
            </ErrorBoundary>
            <LoadStatus />
            <LaunchSiteReadout />
          </main>
          {dashboardOpen && (
            <ErrorBoundary name="The dashboard" className="dashboard">
              <Dashboard />
            </ErrorBoundary>
          )}
          {panelOpen && (
            <ErrorBoundary name="The simulation panel" className="scenario-panel">
              <ScenarioPanel />
            </ErrorBoundary>
          )}
          {compareOpen && (
            <ErrorBoundary name="The comparison panel" className="scenario-panel compare-panel">
              <ComparePanel />
            </ErrorBoundary>
          )}
        </div>
      </DropZone>
      <PlaybackControls />
    </div>
  );
}
