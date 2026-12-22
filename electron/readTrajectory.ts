import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { OpenTrajectoryResult } from './bridge.ts';
import { MAX_FILE_BYTES, TRAJECTORY_EXTENSIONS } from './config.ts';

/**
 * Reads a file the user picked in the native dialog. The size is checked before reading so a
 * huge file is never loaded into memory; parsing and validation happen in the renderer, the
 * same as for a dropped file.
 */
export async function readTrajectory(filePath: string): Promise<OpenTrajectoryResult> {
  const name = path.basename(filePath);
  const extension = path.extname(filePath).slice(1).toLowerCase();
  if (!TRAJECTORY_EXTENSIONS.includes(extension)) {
    return { ok: false, name, error: 'Only .csv and .json trajectory files can be opened.' };
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return { ok: false, name, error: 'Not a regular file.' };
    if (info.size > MAX_FILE_BYTES) {
      const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
      return {
        ok: false,
        name,
        error: `File is ${mb(info.size)}; the limit is ${mb(MAX_FILE_BYTES)}.`,
      };
    }
    return { ok: true, name, data: new Uint8Array(await readFile(filePath)) };
  } catch (error) {
    return { ok: false, name, error: `Could not read the file: ${(error as Error).message}` };
  }
}
