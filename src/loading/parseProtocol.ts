import { packTrajectory, type PackedTrajectory } from '../trajectory/packed.ts';
import { readTrajectoryFile } from './readFile.ts';

/** Main thread -> parse worker. `File` is structured-cloneable; its bytes are not copied. */
export interface ParseRequest {
  id: number;
  file: File;
}

/** Parse worker -> main thread. */
export type ParseResponse =
  | { id: number; ok: true; trajectory: PackedTrajectory; warnings: string[] }
  | { id: number; ok: false; errors: string[] };

/** The worker's whole job, kept separate from the worker globals so it can be unit-tested. */
export async function handleParseRequest({ id, file }: ParseRequest): Promise<{
  response: ParseResponse;
  transfer: Transferable[];
}> {
  const result = await readTrajectoryFile(file);
  if (!result.ok) return { response: { id, ok: false, errors: result.errors }, transfer: [] };
  const trajectory = packTrajectory(result.trajectory);
  return {
    response: { id, ok: true, trajectory, warnings: result.warnings },
    transfer: [trajectory.samples.buffer],
  };
}
