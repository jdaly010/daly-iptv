import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { textPipeline } from './text';

export { textPipeline };

export interface StreamOptions {
  userAgent: string;
  signal?: AbortSignal;
  onChunk: (chunk: Uint8Array) => void | Promise<void>;
}

function doFetch(url: string, userAgent: string, signal?: AbortSignal) {
  if (Platform.OS === 'web') {
    // browsers don't allow setting User-Agent
    return globalThis.fetch(url, { signal });
  }
  return expoFetch(url, { headers: { 'User-Agent': userAgent }, signal });
}

/** Downloads a URL piece by piece, handing each chunk to onChunk. */
export async function streamUrl(url: string, opts: StreamOptions): Promise<void> {
  const res = await doFetch(url, opts.userAgent, opts.signal);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${hostOf(url)}`);
  const body = res.body as ReadableStream<Uint8Array> | null;
  if (!body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    await opts.onChunk(buf);
    return;
  }
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.length) await opts.onChunk(value);
  }
}

export async function fetchText(url: string, userAgent: string, signal?: AbortSignal): Promise<string> {
  const parts: string[] = [];
  const pipe = textPipeline((s) => parts.push(s));
  await streamUrl(url, { userAgent, signal, onChunk: (c) => pipe.push(c) });
  pipe.end();
  return parts.join('');
}

export function hostOf(url: string): string {
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].replace(/^[^@]*@/, '') : url;
}

