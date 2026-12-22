import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary.tsx';

let failure: unknown = null;
function Fragile() {
  if (failure !== null) throw failure as Error;
  return <p>working</p>;
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React and the boundary both log caught errors; keep the test output readable.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failure = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders its children while they work', () => {
    render(
      <ErrorBoundary name="The widget">
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByText('working')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('replaces a failing child with a message, a hint and a retry button', async () => {
    failure = new Error('WebGL is not supported');
    render(
      <ErrorBoundary name="The 3D globe" className="globe-error" hint="Playback still works.">
        <Fragile />
      </ErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('error-fallback', 'globe-error');
    expect(alert).toHaveTextContent('The 3D globe stopped working. WebGL is not supported');
    expect(alert).toHaveTextContent('Playback still works.');
    expect(console.error).toHaveBeenCalledWith('The 3D globe failed', failure, expect.any(String));

    failure = null;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('working')).toBeInTheDocument();
  });

  it('describes thrown values that are not Errors', () => {
    failure = 'bad state';
    render(
      <ErrorBoundary name="The dashboard">
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The dashboard stopped working. bad state');
  });
});
