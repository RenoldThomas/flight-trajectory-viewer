import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadErrorList } from './LoadErrorList.tsx';
import { parseTrajectoryFile } from './parse.ts';

describe('LoadErrorList', () => {
  it('renders nothing when there are no errors', () => {
    const { container } = render(<LoadErrorList fileName="ok.csv" errors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('announces each parse error for a malformed file', () => {
    const result = parseTrajectoryFile('bad.csv', 't_s,lat_deg,lon_deg\n0,0,0\n');
    if (result.ok) throw new Error('expected the parse to fail');

    render(<LoadErrorList fileName="bad.csv" errors={result.errors} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load bad.csv:');
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Missing required column for alt (e.g. "alt_m")']);
  });
});
