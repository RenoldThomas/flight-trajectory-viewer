import { render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobeViewer } from './GlobeViewer.tsx';
import { useViewer } from './ViewerContext.ts';

// Cesium needs WebGL, which jsdom does not have, so the module is replaced with small fakes
// that record how the component uses it.
const fake = vi.hoisted(() => {
  const viewers: { container: Element; options: Record<string, unknown>; destroyed: boolean }[] =
    [];
  return { viewers, ion: { defaultAccessToken: '' } };
});

vi.mock('cesium', () => {
  class Viewer {
    private readonly record;
    constructor(container: Element, options: Record<string, unknown>) {
      this.record = { container, options, destroyed: false };
      fake.viewers.push(this.record);
    }
    isDestroyed() {
      return this.record.destroyed;
    }
    destroy() {
      this.record.destroyed = true;
    }
  }
  class OpenStreetMapImageryProvider {
    readonly kind = 'osm-provider';
    readonly options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
  }
  class ImageryLayer {
    readonly kind = 'layer';
    readonly provider: unknown;
    constructor(provider: unknown) {
      this.provider = provider;
    }
    static fromWorldImagery() {
      return { kind: 'ion-world-imagery' };
    }
  }
  const Terrain = { fromWorldTerrain: () => ({ kind: 'ion-world-terrain' }) };
  return { Viewer, ImageryLayer, OpenStreetMapImageryProvider, Terrain, Ion: fake.ion };
});

describe('GlobeViewer', () => {
  beforeEach(() => {
    fake.viewers.length = 0;
    fake.ion.defaultAccessToken = '';
  });

  it('creates one Viewer in its container on mount and destroys it on unmount', () => {
    const { unmount } = render(<GlobeViewer />);

    expect(fake.viewers).toHaveLength(1);
    const [viewer] = fake.viewers;
    expect(viewer?.container).toBe(screen.getByRole('region', { name: '3D globe' }));
    expect(viewer?.options).toMatchObject({ requestRenderMode: true });
    expect(viewer?.destroyed).toBe(false);

    unmount();
    expect(viewer?.destroyed).toBe(true);
  });

  it('leaves exactly one live Viewer under StrictMode and destroys all on unmount', () => {
    const { unmount } = render(
      <StrictMode>
        <GlobeViewer />
      </StrictMode>,
    );

    // StrictMode mounts, unmounts, and remounts effects in development.
    expect(fake.viewers).toHaveLength(2);
    expect(fake.viewers.filter((v) => !v.destroyed)).toHaveLength(1);

    unmount();
    expect(fake.viewers.every((v) => v.destroyed)).toBe(true);
  });

  it('uses OpenStreetMap imagery and no ion token when none is provided', () => {
    render(<GlobeViewer />);

    const options = fake.viewers[0]?.options;
    expect(options?.baseLayer).toMatchObject({
      provider: {
        kind: 'osm-provider',
        options: { url: 'https://tile.openstreetmap.org/', maximumLevel: 19 },
      },
    });
    expect(options?.terrain).toBeUndefined();
    expect(fake.ion.defaultAccessToken).toBe('');
  });

  it('uses Cesium ion imagery and terrain when a token is provided', () => {
    render(<GlobeViewer ionToken="test-token" />);

    const options = fake.viewers[0]?.options;
    expect(options?.baseLayer).toEqual({ kind: 'ion-world-imagery' });
    expect(options?.terrain).toEqual({ kind: 'ion-world-terrain' });
    expect(fake.ion.defaultAccessToken).toBe('test-token');
  });

  it('gives children the live Viewer through context', () => {
    function ViewerProbe() {
      const viewer = useViewer() as unknown as { isDestroyed: () => boolean };
      return <p>viewer destroyed: {String(viewer.isDestroyed())}</p>;
    }
    render(
      <GlobeViewer>
        <ViewerProbe />
      </GlobeViewer>,
    );
    expect(screen.getByText('viewer destroyed: false')).toBeInTheDocument();
  });

  it('refuses useViewer outside a GlobeViewer', () => {
    function Orphan() {
      useViewer();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow('useViewer must be used inside <GlobeViewer>');
  });
});
