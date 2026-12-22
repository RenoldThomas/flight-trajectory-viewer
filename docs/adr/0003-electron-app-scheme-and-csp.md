# 0003. Desktop: custom `app://` scheme, CSP header, narrow bridge

- **Status:** Accepted
- **Date:** 2026-12-22 (decided in M8)

## Context

The desktop build (M8) wraps the same web app in Electron. The renderer shows third-party content
(map tiles) and parses files the user picks, so it has to be treated as untrusted. The obvious way
to load a built app, `loadFile()` over `file://`, gives every page access to the whole file system
by URL, has no origin to put in the simulation service's CORS list, and cannot send response
headers such as a Content-Security-Policy. Loading the app from a local HTTP server would open a
port any local process can reach.

## Decision

- Register a privileged custom scheme, `app://bundle/`, served by `protocol.handle` from the
  packaged `dist-app/` folder only. Paths are resolved and checked to stay inside that folder.
- Send the CSP as a response header from that handler (a `<meta>` CSP cannot set
  `frame-ancestors` and applies only after parsing starts), with `X-Content-Type-Options: nosniff`.
- Keep Electron's secure defaults on and set them explicitly: `contextIsolation`, `sandbox`,
  `nodeIntegration: false`, `webSecurity`. Call `app.enableSandbox()`.
- The preload exposes three things on `window.desktop` through `contextBridge` (platform, open a
  trajectory file, subscribe to the menu's Open command). File access goes through
  `ipcRenderer.invoke` / `ipcMain.handle`; the main process checks the sender frame's URL and reads
  only the file the user chose in the native dialog, with the same extension and size limits as
  the web app.
- Block navigation, `window.open` (https links open in the system browser), `<webview>`, and all
  permission requests. Flip the security fuses at package time (no `ELECTRON_RUN_AS_NODE`, no
  `NODE_OPTIONS`, no inspector arguments, asar integrity, app only from asar).

## Consequences

- The simulation service allows the `app://bundle` origin explicitly.
- Node reports the origin of a custom-scheme URL as `"null"`, so URL checks compare protocol and
  host instead of `origin`.
- **Compromise:** the CSP includes `'unsafe-eval'`. Knockout, used by Cesium's widgets, evaluates
  bindings with `new Function`, and the app does not start without it. Removing it means replacing
  the Cesium widgets the app uses; it is on the roadmap ([details](../desktop.md#content-security-policy)).
- OpenStreetMap blocks Electron's default User-Agent, so tile requests carry the app's own
  User-Agent and no Referer, per the OSM tile usage policy.
- Playwright cannot drive the packaged app (the inspector fuse is off); the checks run on the
  unpackaged app plus a packaged run inspected with remote debugging during M8
  ([how it was checked](../desktop.md#how-it-was-checked)).
