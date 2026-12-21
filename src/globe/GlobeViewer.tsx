import 'cesium/Build/Cesium/Widgets/widgets.css';
import type { Viewer } from 'cesium';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ViewerContext } from './ViewerContext.ts';
import { createViewer } from './createViewer.ts';

export interface GlobeViewerProps {
  /** Cesium ion token; omit to use OpenStreetMap imagery. */
  ionToken?: string | undefined;
  /** Scene content (entities, clock and camera controllers) that needs the Viewer. */
  children?: ReactNode;
}

/**
 * Owns one Cesium Viewer for the lifetime of the component.
 * The effect cleanup destroys the Viewer, so React StrictMode's mount → unmount → mount
 * in development creates a fresh Viewer instead of leaking a WebGL context.
 * Children render only once the Viewer exists and get it through ViewerContext.
 */
export function GlobeViewer({ ionToken, children }: GlobeViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const created = createViewer(container, ionToken);
    setViewer(created);
    return () => {
      setViewer(null);
      if (!created.isDestroyed()) created.destroy();
    };
  }, [ionToken]);

  return (
    <div className="globe">
      <div ref={containerRef} className="globe-canvas" role="region" aria-label="3D globe" />
      {viewer && <ViewerContext value={viewer}>{children}</ViewerContext>}
    </div>
  );
}
