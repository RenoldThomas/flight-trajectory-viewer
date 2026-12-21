import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useEffect, useRef } from 'react';
import { createViewer } from './createViewer.ts';

export interface GlobeViewerProps {
  /** Cesium ion token; omit to use OpenStreetMap imagery. */
  ionToken?: string | undefined;
}

/**
 * Owns one Cesium Viewer for the lifetime of the component.
 * The effect cleanup destroys the Viewer, so React StrictMode's mount → unmount → mount
 * in development creates a fresh Viewer instead of leaking a WebGL context.
 */
export function GlobeViewer({ ionToken }: GlobeViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const viewer = createViewer(container, ionToken);
    return () => {
      if (!viewer.isDestroyed()) viewer.destroy();
    };
  }, [ionToken]);

  return <div ref={containerRef} className="globe" role="region" aria-label="3D globe" />;
}
