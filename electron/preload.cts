/**
 * Preload for the sandboxed renderer. A sandboxed preload can only require 'electron', so the
 * channel names are repeated here (electron/config.ts has the originals; a test keeps them in
 * sync). Only two narrow functions are exposed, never ipcRenderer itself.
 */
import type { DesktopBridge } from './bridge.ts';

// CommonJS (a sandboxed preload cannot be an ES module); `require` keeps that explicit.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

const bridge: DesktopBridge = {
  platform: process.platform,
  openTrajectoryFile: () =>
    ipcRenderer.invoke('trajectory:open') as ReturnType<DesktopBridge['openTrajectoryFile']>,
  onOpenTrajectoryRequest: (callback) => {
    // Wrapped so the renderer never receives the IPC event (and through it, ipcRenderer).
    const listener = () => {
      callback();
    };
    ipcRenderer.on('menu:open-trajectory', listener);
    return () => {
      ipcRenderer.removeListener('menu:open-trajectory', listener);
    };
  },
};

contextBridge.exposeInMainWorld('desktop', bridge);
