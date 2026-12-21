import type { Viewer } from 'cesium';
import { createContext, use } from 'react';

/** The live Cesium Viewer, provided by <GlobeViewer> to its children once it exists. */
export const ViewerContext = createContext<Viewer | null>(null);

export function useViewer(): Viewer {
  const viewer = use(ViewerContext);
  if (!viewer) throw new Error('useViewer must be used inside <GlobeViewer>');
  return viewer;
}
