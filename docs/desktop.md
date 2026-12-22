# Desktop app (macOS)

A minimal Electron shell around the same web app: the globe, dashboard and simulation panel are
unchanged. What it adds is a native **Open Trajectory…** dialog (button and File menu, ⌘O).
Electron 45.8.2, packaged with electron-builder 26.18.0, Apple silicon (arm64) only.

## Build and run

```bash
npm ci
npm run desktop    # build, then run the app from the repo
npm run dist:mac   # build release/flight-trajectory-viewer-<version>-arm64.dmg and .zip
```

`build:desktop` builds the web app into `dist-app/` with `VITE_CESIUM_ION_TOKEN` set to empty,
so a token in `.env.local` never ends up in a desktop build that might be shared (checked: a
dummy token in an env file appeared in the web build and not in the desktop build). The desktop
app therefore always uses OpenStreetMap imagery.

The simulation panel talks to the service at `http://localhost:8000` like the web app; the
service's CORS defaults include the app's origin, `app://bundle`.

## Security

Choices follow Electron's [security checklist](https://www.electronjs.org/docs/latest/tutorial/security)
(read for Electron 45.8.2). Code: `electron/main.ts`, `electron/preload.cts`, `electron/config.ts`.

| Item                       | What the app does                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Context isolation, sandbox | On for every renderer (`app.enableSandbox()` and explicit `webPreferences`); `nodeIntegration` off, `webSecurity` on, no `<webview>`                                                                                      |
| Preload                    | CommonJS (a sandboxed preload cannot be an ES module); exposes `window.desktop` with three members: `platform`, `openTrajectoryFile()`, `onOpenTrajectoryRequest()`. `ipcRenderer` itself is never exposed                |
| IPC                        | `ipcRenderer.invoke` / `ipcMain.handle`; the handler answers only the app's own top-level frame (`event.senderFrame`)                                                                                                     |
| Loading the app            | From a privileged custom scheme, `app://bundle/`, served by `protocol.handle`, not `file://`; paths are resolved inside `dist-app/` and anything else is a 404                                                            |
| File access                | The main process reads only a file the user picked in the native dialog, only `.csv`/`.json`, and refuses files over 100 MB before reading (same limit as the web app)                                                    |
| Navigation, new windows    | `will-navigate` blocks anything outside `app://bundle`; `setWindowOpenHandler` denies every window and opens https links (e.g. map attribution) in the default browser                                                    |
| Permissions                | Every permission request and check is denied (Electron grants them by default)                                                                                                                                            |
| Fuses (flipped at package) | `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments`, `GrantFileProtocolExtraPrivileges` off; `EnableCookieEncryption`, `EnableEmbeddedAsarIntegrityValidation`, `OnlyLoadAppFromAsar` on |
| DevTools                   | In the View menu only when running unpackaged                                                                                                                                                                             |

### Content-Security-Policy

Sent as a header with every file the app serves:

```text
default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://tile.openstreetmap.org https://*.cesium.com;
connect-src 'self' data: blob: https://*.cesium.com https://tile.openstreetmap.org http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:*;
worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

**Known compromise: `'unsafe-eval'`.** The first build without it did not start: Knockout, the
binding library inside CesiumJS's `Viewer` widgets (home button, scene-mode picker), evaluates
`(0, eval)("this")` at load and compiles every `data-bind` attribute with `new Function`. Removing
it means replacing those widgets (a lower-level `CesiumWidget` plus the app's own buttons), which is
on the roadmap. Until then the risk is limited by the rest of the table: the window only ever loads
the app's own files, cannot navigate elsewhere, and has no Node access. Electron prints its
"Insecure Content-Security-Policy" warning for this when run unpackaged.

### OpenStreetMap tiles

With Electron's default User-Agent every tile came back as an "Access blocked" image (HTTP 200,
so nothing failed visibly). OpenStreetMap's [tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
asks apps for a distinct User-Agent and says native apps must not send a Referer, so tile requests
send `FlightTrajectoryViewer/<version> (+https://github.com/RenoldThomas/flight-trajectory-viewer)`
and no Referer. The globe shows OpenStreetMap's attribution through Cesium's credits.

## How it was checked

Automated (Vitest): path resolution including traversal attempts, the URL rules, the CSP, the
tile request headers, file reading and the size limit, the preload's channel names, and the
renderer's use of the bridge (`electron/config.test.ts`, `src/desktop/bridge.test.ts`).

By hand, driving the app with Playwright on macOS 27.2 (Apple M5):

- **Unpackaged** (`playwright-core`'s Electron launcher): `require` and `process` are undefined in
  the page, the page is a secure context at `app://bundle`, the CSP header is present, a
  traversal request gets 404, navigation to another site and `window.open` are blocked, and the
  main process reports sandbox and context isolation on. Opening the glider sample through the
  native dialog (stubbed in the main process) and the drone sample through File ▸ Open worked;
  `/etc/hosts` was refused with a message. A 1M-sample, 52.3 MB CSV loaded in 1.36 s. The
  simulation service answered `POST /simulate` and the live WebSocket from `app://bundle`.
- **Packaged** (`release/mac-arm64`, connected through Chromium's remote debugging port):
  the same page checks, playback, the dashboard and a simulation run, with no page errors,
  console warnings or failed requests. Playwright's Electron launcher cannot attach to the
  packaged app (it times out), because it relies on Node's `--inspect`, which the fuse disables;
  `ELECTRON_RUN_AS_NODE=1` does not turn the packaged binary into Node.
- `npx @electron/fuses read` shows the fuses above; `codesign --verify --deep --strict` passes.

## Unsigned app and Gatekeeper

The app is **not signed with an Apple Developer ID and not notarized**: that needs a paid Apple
Developer account. It carries only an ad-hoc signature (Apple silicon refuses to run code with
no signature at all), and hardened runtime is off because it needs a real Team ID.

What that means for someone who downloads it:

- macOS quarantines files downloaded by a browser, and Gatekeeper refuses to open a quarantined
  app that is not notarized. Checked here on a copy with the quarantine attribute set:
  `spctl --assess` reports `rejected`. The exact dialog wording depends on the macOS version and
  was not observed (this was checked from the command line, not by downloading in a browser).
- Apple's documented way to open it anyway
  ([Apple Support](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac)):
  try to open the app, then go to **System Settings ▸ Privacy & Security** and click
  **Open Anyway** (available for about an hour after the attempt), and confirm with your login
  password. macOS remembers the exception.
- Only do this for a build you trust; each release has a `SHA256SUMS.txt` to check the download
  against (`shasum -a 256 -c SHA256SUMS.txt`). Building it
  yourself with `npm run dist:mac` avoids the question, because a locally built app is not
  quarantined.

## App icon

`build/icon.png` (1024 px) is rendered from `build/icon.svg`, drawn on Apple's 1024 px grid with
an 824 px tile; electron-builder converts it to `icon.icns` when packaging. Builds before v1.0.0
used Electron's default icon.

## Limitations

- Apple silicon only; no Intel or universal build, and no Windows or Linux packages.
- No auto-update; new versions are downloaded from GitHub Releases by hand.
- The desktop build never uses a Cesium ion token (see above).
