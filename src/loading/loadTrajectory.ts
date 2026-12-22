import type { FlightEvent } from '../flight/events.ts';
import { useAppStore } from '../playback/store.ts';
import { parseTrajectoryFile, type ParseResult } from '../trajectory/parse.ts';
import { ParseWorkerClient } from './parseWorkerClient.ts';
import { SAMPLES } from './samples.ts';

export { MAX_FILE_BYTES, readTrajectoryFile } from './readFile.ts';

let parser: ParseWorkerClient | undefined;
/** Incremented per load, so a slow file finishing after a newer load is dropped. */
let latestLoad = 0;

function applyResult(sourceName: string, result: ParseResult, events?: FlightEvent[]): void {
  const store = useAppStore.getState();
  if (result.ok) store.loadTrajectory(result.trajectory, sourceName, result.warnings, events);
  else store.failLoad(sourceName, result.errors);
}

/** Parses a user-chosen file in the parse worker and loads it; failures go to loadFailure. */
export async function loadTrajectoryFile(file: File): Promise<void> {
  const load = ++latestLoad;
  useAppStore.getState().beginLoad(file.name);
  const result = await parseFile(file);
  if (load === latestLoad) applyResult(file.name, result);
}

/** Parses a file in the parse worker without loading it (e.g. to add it to a comparison). */
export function parseFile(file: File): Promise<ParseResult> {
  parser ??= new ParseWorkerClient();
  return parser.parse(file);
}

/** Loads one of the bundled sample trajectories by id. */
export function loadSample(id: string): void {
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) return;
  latestLoad++;
  applyResult(sample.fileName, parseTrajectoryFile(sample.fileName, sample.text));
}

/** For anything else that produces a parsed trajectory (e.g. the simulation service). */
export function loadParsed(sourceName: string, result: ParseResult, events?: FlightEvent[]): void {
  latestLoad++;
  applyResult(sourceName, result, events);
}
