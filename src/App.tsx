import { GlobeViewer } from './globe/GlobeViewer.tsx';

export function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1>Flight Trajectory Viewer</h1>
      </header>
      <main className="app-main">
        <GlobeViewer ionToken={import.meta.env.VITE_CESIUM_ION_TOKEN} />
      </main>
    </div>
  );
}
