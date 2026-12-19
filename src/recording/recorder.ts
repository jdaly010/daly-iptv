// Android/iOS recorder: saves a live channel to a .ts file on the device.
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { fetchText, streamUrl } from '../core/stream';
import type { Recording } from '../types';

export const RECORDING_SUPPORTED = true;

function recordingsDir(): Directory {
  const d = new Directory(Paths.document, 'recordings');
  if (!d.exists) d.create({ idempotent: true, intermediates: true });
  return d;
}

export function recordingFile(id: string): File {
  return new File(recordingsDir(), `${id}.ts`);
}

export function deleteRecordingById(id: string) {
  try {
    const f = recordingFile(id);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

export function deleteRecordingFile(uri?: string) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

export function freeSpaceBytes(): number {
  try {
    return Paths.availableDiskSpace;
  } catch {
    return -1;
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });

function resolveUrl(base: string, ref: string): string {
  if (/^https?:\/\//i.test(ref)) return ref;
  if (ref.startsWith('/')) {
    const m = /^(https?:\/\/[^/]+)/i.exec(base);
    return (m ? m[1] : '') + ref;
  }
  return base.substring(0, base.split('?')[0].lastIndexOf('/') + 1) + ref;
}

/** Records an HLS (.m3u8) channel by downloading its segments in order. */
async function recordHls(
  url: string,
  write: (b: Uint8Array) => void,
  ua: string,
  signal: AbortSignal,
  seen: Set<string>,
): Promise<boolean> {
  let mediaUrl = url;
  const first = await fetchText(url, ua, signal);
  if (first.includes('#EXT-X-STREAM-INF')) {
    // master playlist: pick the highest-bandwidth variant
    const lines = first.split(/\r?\n/);
    let best = -1;
    for (let i = 0; i < lines.length; i++) {
      const m = /BANDWIDTH=(\d+)/.exec(lines[i]);
      if (m && lines[i + 1] && !lines[i + 1].startsWith('#') && +m[1] > best) {
        best = +m[1];
        mediaUrl = resolveUrl(url, lines[i + 1].trim());
      }
    }
  }
  while (!signal.aborted) {
    const text = await fetchText(mediaUrl, ua, signal);
    const lines = text.split(/\r?\n/);
    const target = Number(/#EXT-X-TARGETDURATION:(\d+)/.exec(text)?.[1] ?? 6);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const seg = resolveUrl(mediaUrl, line);
      if (seen.has(seg)) continue;
      seen.add(seg);
      if (signal.aborted) break;
      await streamUrl(seg, { userAgent: ua, signal, onChunk: write });
    }
    if (text.includes('#EXT-X-ENDLIST')) return true; // the stream really ended
    await sleep(Math.max(2, target / 2) * 1000, signal);
  }
  return false;
}

/**
 * Records until `signal` aborts (the scheduler aborts it at the end time).
 * Reconnects if the provider drops the stream mid-recording.
 */
export async function runRecording(
  rec: Recording,
  ua: string,
  signal: AbortSignal,
  onBytes: (total: number) => void,
): Promise<{ file: string; bytes: number }> {
  const file = recordingFile(rec.id);
  if (!file.exists) file.create({ intermediates: true });
  const handle = file.open(FileMode.Append);
  let total = file.size || 0;
  let lastReport = 0;
  const write = (b: Uint8Array) => {
    handle.writeBytes(b);
    total += b.length;
    if (total - lastReport > 1_000_000) {
      lastReport = total;
      onBytes(total);
    }
  };
  const urls = [rec.url, rec.backupUrl].filter((u): u is string => !!u);
  let attempt = 0;
  let lastError: unknown = null;
  const seenSegments = new Set<string>(); // kept across reconnects so nothing is saved twice
  try {
    while (!signal.aborted && Date.now() < rec.end) {
      const url = urls[attempt % urls.length];
      try {
        if (/\.m3u8(\?|$)/i.test(url)) {
          if (await recordHls(url, write, ua, signal, seenSegments)) break;
        } else {
          await streamUrl(url, { userAgent: ua, signal, onChunk: write });
        }
      } catch (e) {
        if (signal.aborted) break;
        lastError = e;
      }
      if (signal.aborted || Date.now() >= rec.end) break;
      attempt++;
      await sleep(Math.min(10000, 1000 * attempt), signal);
    }
  } finally {
    handle.close();
  }
  onBytes(total);
  if (total === 0) {
    file.delete();
    throw lastError instanceof Error ? lastError : new Error('The channel sent no video.');
  }
  return { file: file.uri, bytes: total };
}
