/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Free Cesium ion token (https://ion.cesium.com/tokens). Optional: without it the globe uses OpenStreetMap. */
  readonly VITE_CESIUM_ION_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
