import { describe, expect, it } from 'vitest';
import { resolveImagery } from './imagery.ts';

describe('resolveImagery', () => {
  it.each([undefined, '', '   '])('falls back to OpenStreetMap for token %j', (token) => {
    expect(resolveImagery(token)).toEqual({ kind: 'osm' });
  });

  it('uses Cesium ion with a trimmed token when one is provided', () => {
    expect(resolveImagery('  abc123  ')).toEqual({ kind: 'ion', token: 'abc123' });
  });
});
