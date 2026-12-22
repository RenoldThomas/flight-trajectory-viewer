// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES as WEB_MAX_FILE_BYTES } from '../src/loading/readFile.ts';
import {
  CONTENT_SECURITY_POLICY,
  MAX_FILE_BYTES,
  MENU_OPEN_CHANNEL,
  OPEN_TRAJECTORY_CHANNEL,
  isAppUrl,
  isSafeExternalUrl,
  osmRequestHeaders,
  resolveAppPath,
} from './config.ts';
import { readTrajectory } from './readTrajectory.ts';

const root = path.resolve('/srv/app/dist-app');

describe('resolveAppPath', () => {
  it('maps app://bundle URLs into the renderer folder', () => {
    expect(resolveAppPath(root, 'app://bundle/index.html')).toBe(path.join(root, 'index.html'));
    expect(resolveAppPath(root, 'app://bundle/')).toBe(path.join(root, 'index.html'));
    expect(resolveAppPath(root, 'app://bundle/assets/index.js?v=1#x')).toBe(
      path.join(root, 'assets/index.js'),
    );
    expect(resolveAppPath(root, 'app://bundle/cesium/Assets/a%20b.json')).toBe(
      path.join(root, 'cesium/Assets/a b.json'),
    );
  });

  it.each([
    'app://bundle/../../etc/passwd',
    'app://bundle/%2e%2e/%2e%2e/etc/passwd',
    'app://bundle/assets/../../../etc/passwd',
  ])('keeps %s inside the folder (the URL parser removes the dot segments)', (url) => {
    const resolved = resolveAppPath(root, url);
    expect(resolved === null || resolved.startsWith(root + path.sep)).toBe(true);
  });

  it.each([
    'app://bundle/..%2f..%2fetc%2fpasswd',
    'app://bundle/%00index.html',
    'app://bundle/%E0%A4%A',
    'app://other/index.html',
    'https://bundle/index.html',
    'not a url',
  ])('refuses %s', (url) => {
    expect(resolveAppPath(root, url)).toBeNull();
  });
});

describe('URL rules', () => {
  it('opens only https links outside the app', () => {
    expect(isSafeExternalUrl('https://www.openstreetmap.org/copyright')).toBe(true);
    for (const url of [
      'http://example.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'smb://x',
    ]) {
      expect(isSafeExternalUrl(url)).toBe(false);
    }
  });

  it('recognises only the app origin as the app', () => {
    expect(isAppUrl('app://bundle/index.html')).toBe(true);
    expect(isAppUrl('app://evil/index.html')).toBe(false);
    expect(isAppUrl('app://bundle.evil/index.html')).toBe(false);
    expect(isAppUrl('https://bundle/index.html')).toBe(false);
  });
});

describe('OpenStreetMap tile requests', () => {
  it('identify the app and send no Referer', () => {
    const headers = osmRequestHeaders(
      {
        'User-Agent': 'Mozilla/5.0 … Electron/45.8.2',
        Referer: 'app://bundle/',
        Accept: 'image/*',
      },
      '0.6.0',
    );
    expect(headers).toEqual({
      Accept: 'image/*',
      'User-Agent':
        'FlightTrajectoryViewer/0.6.0 (+https://github.com/RenoldThomas/flight-trajectory-viewer)',
    });
  });
});

describe('Content-Security-Policy', () => {
  it('allows no inline or remote script and no plugins', () => {
    const script = CONTENT_SECURITY_POLICY.split('; ').find((d) => d.startsWith('script-src'));
    // 'unsafe-eval' only for Knockout inside CesiumJS's widgets (see config.ts).
    expect(script).toBe("script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("base-uri 'none'");
  });
});

describe('readTrajectory', () => {
  it('reads a CSV or JSON file and refuses other files', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ftv-'));
    const csv = path.join(dir, 'flight.CSV');
    await writeFile(csv, 't_s,lat_deg,lon_deg,alt_m\n');
    const ok = await readTrajectory(csv);
    expect(ok).toMatchObject({ ok: true, name: 'flight.CSV' });
    if (ok.ok) expect(new TextDecoder().decode(ok.data)).toContain('t_s');

    const exe = path.join(dir, 'tool.sh');
    await writeFile(exe, 'echo hi');
    expect(await readTrajectory(exe)).toMatchObject({ ok: false, name: 'tool.sh' });
    expect(await readTrajectory(path.join(dir, 'missing.json'))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Could not read the file/) as string,
    });
  });

  it('uses the same size limit as the web app', () => {
    expect(MAX_FILE_BYTES).toBe(WEB_MAX_FILE_BYTES);
  });
});

describe('preload', () => {
  it('uses the channel names from config.ts and exposes no raw ipcRenderer', () => {
    const source = readFileSync(path.join(import.meta.dirname, 'preload.cts'), 'utf8');
    expect(source).toContain(`'${OPEN_TRAJECTORY_CHANNEL}'`);
    expect(source).toContain(`'${MENU_OPEN_CHANNEL}'`);
    expect(source).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer/);
  });
});
