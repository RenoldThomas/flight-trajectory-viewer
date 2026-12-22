import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { DropZone } from './DropZone.tsx';
import { LoadStatus } from './LoadStatus.tsx';
import { TrajectoryLoader } from './TrajectoryLoader.tsx';
import {
  MAX_FILE_BYTES,
  loadSample,
  loadTrajectoryFile,
  readTrajectoryFile,
} from './loadTrajectory.ts';
import { SAMPLES } from './samples.ts';

const store = () => useAppStore.getState();

const VALID_CSV = [
  '# name: Uploaded flight',
  '# epoch: 2026-06-01T15:00:00Z',
  '# height_reference: WGS84_ELLIPSOID',
  't_s,lat_deg,lon_deg,alt_m,mach',
  '0,40,-80,100,0.1',
  '1,40.0001,-80,110,0.1',
].join('\n');

const csvFile = (text: string, name = 'flight.csv') => new File([text], name, { type: 'text/csv' });

function renderLoaderUi() {
  return {
    user: userEvent.setup(),
    ...render(
      <>
        <TrajectoryLoader />
        <LoadStatus />
      </>,
    ),
  };
}

describe('loading trajectories', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it.each(SAMPLES)('loads the $label sample', ({ id, fileName }) => {
    loadSample(id);
    expect(store().loaded?.sourceName).toBe(fileName);
    expect(store().loadFailure).toBeNull();
  });

  it('picks a sample from the dropdown', async () => {
    const { user } = renderLoaderUi();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sample' }), 'glider');
    expect(store().loaded?.trajectory.vehicle).toBe('glider');
    expect(screen.getByRole('combobox', { name: 'Sample' })).toHaveValue('glider');
  });

  it('loads an opened file and shows its warnings', async () => {
    const { user } = renderLoaderUi();
    await user.upload(screen.getByLabelText('Trajectory file'), csvFile(VALID_CSV));

    // The status reads "Reading flight.csv…" first, then shows the warnings.
    expect(
      await screen.findByText('Ignoring column "mach" (not a recognized quantity)'),
    ).toBeInTheDocument();
    expect(store().loaded?.trajectory.name).toBe('Uploaded flight');
    expect(screen.getByRole('combobox', { name: 'Sample' })).toHaveValue('');
  });

  it('shows errors for a malformed file and keeps the previous trajectory', async () => {
    loadSample('glider');
    const { user } = renderLoaderUi();
    await user.upload(
      screen.getByLabelText('Trajectory file'),
      csvFile('t_s,lat_deg,lon_deg,alt_m\n0,95,0,0\n', 'broken.csv'),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load broken.csv');
    expect(alert).toHaveTextContent('name is required');
    expect(store().loaded?.sourceName).toBe('glider.csv');

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows which file is being read until parsing finishes', async () => {
    const pending = loadTrajectoryFile(csvFile(VALID_CSV, 'slow.csv'));
    render(<LoadStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('Reading slow.csv…');
    await pending;
    expect(store().pendingLoad).toBeNull();
    expect(await screen.findByText(/Ignoring column "mach"/)).toBeInTheDocument();
  });

  it('keeps the newest load when an older file finishes later', async () => {
    const older = loadTrajectoryFile(csvFile(VALID_CSV, 'older.csv'));
    loadSample('glider');
    await older;
    expect(store().loaded?.sourceName).toBe('glider.csv');
  });

  it('refuses files over the size limit without reading them', async () => {
    const file = csvFile('x', 'huge.csv');
    Object.defineProperty(file, 'size', { value: MAX_FILE_BYTES + 1 });
    const text = vi.spyOn(file, 'text');
    const result = await readTrajectoryFile(file);
    expect(result).toEqual({ ok: false, errors: ['"huge.csv" is 100.0 MB; the limit is 100 MB'] });
    expect(text).not.toHaveBeenCalled();
  });

  it.each([
    [new Error('The file was moved'), 'The file was moved'],
    ['disk gone', 'disk gone'],
  ])('reports a file that cannot be read (%s)', async (thrown, detail) => {
    const file = csvFile('x', 'moved.csv');
    vi.spyOn(file, 'text').mockRejectedValue(thrown);
    expect(await readTrajectoryFile(file)).toEqual({
      ok: false,
      errors: [`Could not read "moved.csv": ${detail}`],
    });
  });
});

describe('DropZone', () => {
  const file = csvFile(VALID_CSV);
  const filesTransfer = { types: ['Files'], files: [file] };

  it('shows a hint while a file is dragged over it and passes the dropped file on', () => {
    const onFile = vi.fn();
    render(
      <DropZone onFile={onFile}>
        <p>globe</p>
      </DropZone>,
    );
    const target = screen.getByText('globe');

    fireEvent.dragEnter(target, { dataTransfer: filesTransfer });
    expect(screen.getByText('Drop a .csv or .json trajectory file')).toBeInTheDocument();

    fireEvent.drop(target, { dataTransfer: filesTransfer });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.queryByText('Drop a .csv or .json trajectory file')).not.toBeInTheDocument();
  });

  it('ignores drags that carry no files', () => {
    render(
      <DropZone onFile={vi.fn()}>
        <p>globe</p>
      </DropZone>,
    );
    fireEvent.dragEnter(screen.getByText('globe'), {
      dataTransfer: { types: ['text/plain'], files: [] },
    });
    expect(screen.queryByText('Drop a .csv or .json trajectory file')).not.toBeInTheDocument();
  });

  it('hides the hint when the drag leaves', () => {
    render(
      <DropZone onFile={vi.fn()}>
        <p>globe</p>
      </DropZone>,
    );
    const target = screen.getByText('globe');
    fireEvent.dragEnter(target, { dataTransfer: filesTransfer });
    fireEvent.dragLeave(target, { dataTransfer: filesTransfer });
    expect(screen.queryByText('Drop a .csv or .json trajectory file')).not.toBeInTheDocument();
  });
});
