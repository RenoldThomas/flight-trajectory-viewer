import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-app',
    'dist-electron',
    'coverage',
    'release',
    'node_modules',
    'playwright-report',
    'test-results',
    'perf-data',
    '**/.venv',
  ]),
  {
    files: ['**/*.{ts,tsx,cts}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Cesium's .d.ts declares interface-like types (Property, MaterialProperty, ImageryProvider, …)
    // as classes that the concrete implementations do not `extend`, and Electron's returns class
    // instances from factories (Menu.buildFromTemplate, BrowserWindow.fromWebContents), so this
    // rule reports valid code in both. It stays on everywhere else.
    files: ['src/globe/**/*.{ts,tsx}', 'electron/**/*.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    // The coordinate library stays independent of CesiumJS (tests may cross-check against it).
    files: ['src/geo/**/*.ts'],
    ignores: ['src/geo/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'cesium', message: 'src/geo must not depend on CesiumJS.' }] },
      ],
    },
  },
  {
    // Electron main process and preload run in Node, not the browser.
    files: ['electron/**/*.{ts,cts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // Node script whose page.evaluate() callbacks run in the browser.
    files: ['scripts/measure-performance.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  prettier,
]);
