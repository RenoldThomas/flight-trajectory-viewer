import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { installFakeCanvasContext } from './canvas.ts';

if (typeof HTMLCanvasElement !== 'undefined') installFakeCanvasContext();

afterEach(() => {
  cleanup();
});
