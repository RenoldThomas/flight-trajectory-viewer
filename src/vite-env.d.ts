/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Free Cesium ion token (https://ion.cesium.com/tokens). Optional: without it the globe uses OpenStreetMap. */
  readonly VITE_CESIUM_ION_TOKEN?: string;
  /** Simulation service base URL (sim/). Optional: defaults to http://localhost:8000. */
  readonly VITE_SIM_API_URL?: string;
  /** Tests only: a running service for src/simulation/integration.test.ts. Never bundled. */
  readonly VITE_SIM_INTEGRATION_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
