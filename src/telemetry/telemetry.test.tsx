import { act, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { LaunchSiteReadout } from './LaunchSiteReadout.tsx';
import { formatDistance, formatLatLon } from './format.ts';
import { relativeToLaunchSite } from './launchSite.ts';

const trajectory = makeTrajectory(); // climbs north-east from (40 N, 80 W, 1000 m)

describe('relativeToLaunchSite', () => {
  it('is zero at launch with no bearing', () => {
    const state = relativeToLaunchSite(trajectory, 0);
    expect(state.site).toEqual({ lat: 40, lon: -80, height: 1000 });
    expect(Math.hypot(state.enu.e, state.enu.n, state.enu.u)).toBeLessThan(1e-6);
    expect(state.groundRange).toBeLessThan(1e-6);
    expect(state.bearing).toBeNull();
    expect(state.height).toBeCloseTo(1000, 6);
  });

  it('measures the final position north-east of the site and higher', () => {
    const state = relativeToLaunchSite(trajectory, 10);
    // 0.001° latitude ≈ 111 m north; 0.0012° longitude at 40° N ≈ 102 m east.
    expect(state.enu.n).toBeCloseTo(111.05, 0);
    expect(state.enu.e).toBeCloseTo(102.2, 0);
    expect(state.enu.u).toBeCloseTo(50, 0);
    expect(state.groundRange).toBeCloseTo(Math.hypot(state.enu.e, state.enu.n), -1);
    expect(state.bearing).toBeGreaterThan(40);
    expect(state.bearing).toBeLessThan(45);
    expect(state.height).toBeCloseTo(1050, 6);
  });
});

describe('formatting', () => {
  it.each([
    [0, '0 m'],
    [845.4, '845 m'],
    [-1234.5, '-1,235 m'],
    [9_999, '9,999 m'],
    [12_345, '12.35 km'],
    [113_372, '113.37 km'],
  ])('formats %d m as %s', (metres, text) => {
    expect(formatDistance(metres)).toBe(text);
  });

  it('formats hemispheres', () => {
    expect(formatLatLon(37.8402, -75.4788)).toBe('37.84020° N, 75.47880° W');
    expect(formatLatLon(-33.9, 151.2)).toBe('33.90000° S, 151.20000° E');
  });
});

describe('LaunchSiteReadout', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('renders nothing without a trajectory', () => {
    const { container } = render(<LaunchSiteReadout />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the site and updates as playback time changes', () => {
    useAppStore.getState().loadTrajectory(trajectory, 'fixture.csv');
    render(<LaunchSiteReadout />);
    const panel = screen.getByRole('region', { name: 'Position relative to launch site' });
    expect(panel).toHaveTextContent('40.00000° N, 80.00000° W, 1,000 m HAE');
    expect(within(panel).getByText('Bearing').nextElementSibling).toHaveTextContent('—');

    act(() => {
      useAppStore.getState().syncTimeFromClock(10);
    });
    expect(within(panel).getByText('North').nextElementSibling).toHaveTextContent('111 m');
    expect(within(panel).getByText('Bearing').nextElementSibling).toHaveTextContent(
      /^4\d\.\d° NE$/,
    );
    expect(within(panel).getByText('Height (HAE)').nextElementSibling).toHaveTextContent('1,050 m');
  });
});
