import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';

// The globe has its own tests; here it is a stub so App tests do not need Cesium.
vi.mock('./globe/GlobeViewer.tsx', () => ({
  GlobeViewer: () => <div role="region" aria-label="3D globe" />,
}));

describe('App', () => {
  it('renders the app title as the main heading', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Flight Trajectory Viewer' }),
    ).toBeInTheDocument();
  });

  it('renders the globe', () => {
    render(<App />);
    expect(screen.getByRole('region', { name: '3D globe' })).toBeInTheDocument();
  });
});
