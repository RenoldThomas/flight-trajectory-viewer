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
    // Libraries go in their own chunks, which only change when a dependency is upgraded, so a
    // redeploy of app code does not make returning visitors download CesiumJS again.
    // https://rolldown.rs/in-depth/manual-code-splitting
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'cesium',
              test: /[\\/]node_modules[\\/](@cesium[\\/]|cesium[\\/])/,
              priority: 2,
            },
            { name: 'vendor', test: /[\\/]node_modules[\\/]/, priority: 1 },
          ],
        },
      },
    },
    // The CesiumJS chunk alone is about 4 MB minified (1.1 MB gzip); it cannot be split further
    // without lazy-loading the globe, which is the app's main view (docs/performance.md).
    chunkSizeWarningLimit: 4500,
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
          'src/simulation/{api,scenario,units,liveSession,ensembleDraft}.ts',
          'src/compare/{summary,format,store,actions}.ts',
          'src/loading/{parseProtocol,parseWorkerClient,readFile}.ts',
          'electron/{config,readTrajectory}.ts',
        ].map((glob) => [glob, { statements: 80, branches: 80, functions: 80, lines: 80 }]),
      ),
    },
  },
});
