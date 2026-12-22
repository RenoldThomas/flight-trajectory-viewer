import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialCompareState, useCompareStore } from '../compare/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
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
});
