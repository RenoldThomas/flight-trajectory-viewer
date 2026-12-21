import { useAppStore } from '../playback/store.ts';
import { parseTrajectoryFile, type ParseResult } from '../trajectory/parse.ts';
import { SAMPLES } from './samples.ts';

/** Larger files are refused before reading; parsing in a Web Worker comes in M6. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export async function readTrajectoryFile(file: File): Promise<ParseResult> {
  if (file.size > MAX_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return { ok: false, errors: [`"${file.name}" is ${mb} MB; the limit is 50 MB`] };
  }
  try {
    return parseTrajectoryFile(file.name, await file.text());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, errors: [`Could not read "${file.name}": ${detail}`] };
  }
}

function applyResult(sourceName: string, result: ParseResult): void {
  const store = useAppStore.getState();
  if (result.ok) store.loadTrajectory(result.trajectory, sourceName, result.warnings);
  else store.failLoad(sourceName, result.errors);
}

/** Reads, parses, and loads a user-chosen file; failures go to the store's loadFailure. */
export async function loadTrajectoryFile(file: File): Promise<void> {
  applyResult(file.name, await readTrajectoryFile(file));
}

/** Loads one of the bundled sample trajectories by id. */
export function loadSample(id: string): void {
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) return;
  applyResult(sample.fileName, parseTrajectoryFile(sample.fileName, sample.text));
}
