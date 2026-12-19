// Recording isn't available in the PC/web version.
import type { Recording } from '../types';

export const RECORDING_SUPPORTED = false;

export function deleteRecordingFile(_uri?: string) {}

export function deleteRecordingById(_id: string) {}

export function freeSpaceBytes(): number {
  return -1;
}

export async function runRecording(
  _rec: Recording,
  _ua: string,
  _signal: AbortSignal,
  _onBytes: (total: number) => void,
): Promise<{ file: string; bytes: number }> {
  throw new Error('Recording is only available in the Android app.');
}
