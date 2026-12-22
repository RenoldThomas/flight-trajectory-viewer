/**
 * Electron main process: a minimal, locked-down shell around the same web app. Security
 * choices follow https://www.electronjs.org/docs/latest/tutorial/security (see docs/desktop.md).
 */
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  session,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  APP_ORIGIN,
  APP_SCHEME,
  CONTENT_SECURITY_POLICY,
  MENU_OPEN_CHANNEL,
  OPEN_TRAJECTORY_CHANNEL,
  OSM_TILE_URLS,
  TRAJECTORY_EXTENSIONS,
  isAppUrl,
  isSafeExternalUrl,
  osmRequestHeaders,
  resolveAppPath,
} from './config.ts';
import { readTrajectory } from './readTrajectory.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The web app built for the desktop (npm run build:desktop). */
const rendererRoot = path.join(app.getAppPath(), 'dist-app');
const preloadPath = path.join(here, 'preload.cjs');

// Must run before `ready`. "standard" gives the scheme real origins (so workers, fetch and
// relative URLs behave as on https), "secure" makes it a secure context.
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
// Every renderer is sandboxed, including any created later.
app.enableSandbox();

async function serveAppFile(request: Request): Promise<Response> {
  const file = resolveAppPath(rendererRoot, request.url);
  if (!file) return new Response('Not found', { status: 404 });
  let response: Response;
  try {
    response = await net.fetch(pathToFileURL(file).toString());
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(response.body, { status: response.status, headers });
}

/** IPC is answered only for the app's own top-level page (security checklist #17). */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  return frame !== null && frame.parent === null && isAppUrl(frame.url);
}

async function openTrajectory(window: BrowserWindow | null) {
  const options = {
    title: 'Open trajectory',
    properties: ['openFile' as const],
    filters: [{ name: 'Trajectory (CSV or JSON)', extensions: TRAJECTORY_EXTENSIONS }],
  };
  const { canceled, filePaths } = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  const [filePath] = filePaths;
  if (canceled || filePath === undefined) return null;
  return readTrajectory(filePath);
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Flight Trajectory Viewer',
    backgroundColor: '#0b0f14',
    show: false,
    webPreferences: {
      preload: preloadPath,
      // All defaults in current Electron; stated so a reader does not have to know that.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });
  window.once('ready-to-show', () => {
    window.show();
  });
  void window.loadURL(`${APP_ORIGIN}/index.html`);
  return window;
}

function buildMenu(): Menu {
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Trajectory…',
          accelerator: 'CmdOrCtrl+O',
          click: (_item, window) => {
            // The renderer opens the dialog through the same IPC call as its own button.
            if (window instanceof BrowserWindow) window.webContents.send(MENU_OPEN_CHANNEL);
          },
        },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as const]),
      ],
    },
    { role: 'windowMenu' },
  ];
  return Menu.buildFromTemplate(template);
}

// Navigation, new windows and <webview> are locked down for every web contents.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    // e.g. Cesium's "Data attribution" links: open https in the browser, nothing in the app.
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
});

void app.whenReady().then(() => {
  // Electron grants every permission request by default; the app needs none.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: OSM_TILE_URLS },
    (details, callback) => {
      callback({ requestHeaders: osmRequestHeaders(details.requestHeaders, app.getVersion()) });
    },
  );

  protocol.handle(APP_SCHEME, serveAppFile);

  ipcMain.handle(OPEN_TRAJECTORY_CHANNEL, (event) => {
    if (!isTrustedSender(event))
      throw new Error(`Refused IPC from ${event.senderFrame?.url ?? 'unknown'}`);
    return openTrajectory(BrowserWindow.fromWebContents(event.sender));
  });

  Menu.setApplicationMenu(buildMenu());
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
