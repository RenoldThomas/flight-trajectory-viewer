import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialCompareState, useCompareStore } from '../compare/store.ts';
import { EnsembleResponseSchema } from '../simulation/api.ts';
import { initialSimState, useSimStore } from '../simulation/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
import { recorded } from '../test/simServer.ts';
import { OverlayScene } from './OverlayScene.tsx';
import { ViewerContext } from './ViewerContext.ts';

function setup() {
  const { fake, viewer } = makeFakeViewer();
  const utils = render(
    <ViewerContext value={viewer}>
      <OverlayScene />
    </ViewerContext>,
  );
  return { fake, ...utils };
}

const ids = (fake: ReturnType<typeof makeFakeViewer>['fake']) =>
  fake.entities.values.map((e) => e.id);

describe('OverlayScene', () => {
  beforeEach(() => {
    useCompareStore.setState(initialCompareState);
    useSimStore.setState(initialSimState);
  });

  it('adds and removes comparison paths as the list changes', () => {
    const { fake } = setup();
    expect(ids(fake)).toEqual([]);
    act(() => {
      useCompareStore.getState().addOverlay(makeTrajectory({ name: 'A' }), 'a.csv');
    });
    const [first] = useCompareStore.getState().overlays;
    expect(ids(fake)).toEqual([
      `overlay-${String(first?.id)}-path`,
      `overlay-${String(first?.id)}-label`,
    ]);
    act(() => {
      useCompareStore.getState().removeOverlay(first?.id ?? -1);
    });
    expect(ids(fake)).toEqual([]);
  });

  it('draws an ensemble, frames it, and removes it when cleared', () => {
    const { fake, unmount } = setup();
    const result = EnsembleResponseSchema.parse(recorded.ensemble);
    act(() => {
      useSimStore.setState({ ensemble: { status: 'succeeded', id: 3, result } });
    });
    expect(ids(fake)).toContain('ensemble-3-nominal');
    expect(ids(fake).filter((id) => id.startsWith('ensemble-3-run-'))).toHaveLength(
      result.runs.length,
    );
    expect(fake.zoomTo).toHaveBeenCalledTimes(1);
    act(() => {
      useSimStore.getState().clearEnsemble();
    });
    expect(ids(fake)).toEqual([]);
    unmount();
  });
});
