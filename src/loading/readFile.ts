import { parseTrajectoryFile, type ParseResult } from '../trajectory/parse.ts';

/**
 * Larger files are refused before reading. A 1,000,000-sample CSV (the sample limit) with
 * velocity is about 52 MB, so this leaves room for longer number formats.
 */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Reads and parses a file. Runs in the parse worker, or on the main thread as a fallback. */
export async function readTrajectoryFile(file: File): Promise<ParseResult> {
  if (file.size > MAX_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    const limit = String(MAX_FILE_BYTES / (1024 * 1024));
    return { ok: false, errors: [`"${file.name}" is ${mb} MB; the limit is ${limit} MB`] };
  }
  try {
    return parseTrajectoryFile(file.name, await file.text());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, errors: [`Could not read "${file.name}": ${detail}`] };
  }
}
