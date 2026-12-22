import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { defineConfig } from 'vitest/config';

// Site base path: "/" locally; the Pages workflow sets BASE_PATH=/flight-trajectory-viewer/.
const base = process.env.BASE_PATH ?? '/';

// CesiumJS loads Workers, Assets, Widgets and ThirdParty files at runtime, so they are
// copied to <outDir>/cesium/ and Cesium is told where to find them via CESIUM_BASE_URL.
// Setup follows https://github.com/CesiumGS/cesium-vite-example
const cesiumSource = 'node_modules/cesium/Build/Cesium';
const cesiumDir = 'cesium';
const cesiumRuntimeDirs = ['Workers', 'Assets', 'Widgets', 'ThirdParty'];

// https://vite.dev/config/ and https://vitest.dev/config/
export default defineConfig({
  base,
  define: {
    CESIUM_BASE_URL: JSON.stringify(`${base}${cesiumDir}`),
  },
  plugins: [
    react(),
    viteStaticCopy({
      targets: cesiumRuntimeDirs.map((dir) => ({
        src: `${cesiumSource}/${dir}`,
        dest: cesiumDir,
        // v4 preserves source paths; strip "node_modules/cesium/Build/Cesium".
        rename: { stripBase: 4 },
      })),
    }),
  ],
  build: {
    // CesiumJS alone is several MB minified; code-splitting is revisited in M9.
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'electron/**/*.test.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'electron/**/*.ts'],
      exclude: [
        '**/*.test.{ts,tsx}',
        'src/test/**',
        'src/vite-env.d.ts',
        // Entry points and process glue, exercised by the Playwright and Electron runs instead.
        'src/main.tsx',
        'src/loading/parse.worker.ts',
        'electron/main.ts',
        'electron/preload.cts',
        'electron/bridge.ts',
      ],
      reporter: ['text-summary', 'html', 'lcov'],
      // Library code: no React, CesiumJS or Electron. 80% is the floor, per group of files.
      thresholds: Object.fromEntries(
        [
          'src/{geo,flight,trajectory,telemetry}/**/*.ts',
          'src/playback/{store,timeline}.ts',
          'src/simulation/{api,scenario,units,liveSession}.ts',
          'src/loading/{parseProtocol,parseWorkerClient,readFile}.ts',
          'electron/{config,readTrajectory}.ts',
        ].map((glob) => [glob, { statements: 80, branches: 80, functions: 80, lines: 80 }]),
      ),
    },
  },
});
