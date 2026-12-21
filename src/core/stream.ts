import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { textPipeline } from './text';

export { textPipeline };

export interface StreamOptions {
  userAgent: string;
  signal?: AbortSignal;
  onChunk: (chunk: Uint8Array) => void | Promise<void>;
  /** Give up if the server hasn't answered within this time (default 30 s). */
  connectTimeoutMs?: number;
  /** Give up if no data arrives for this long mid-download (default 60 s). */
  stallTimeoutMs?: number;
}

function doFetch(url: string, userAgent: string, signal?: AbortSignal) {
  if (Platform.OS === 'web') {
    // browsers don't allow setting User-Agent; the PC (desktop) app swaps this header in for it.
    // Plain browsers would reject the extra header, so only send it inside the desktop app.
    const inDesktopApp = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
    return globalThis.fetch(url, inDesktopApp ? { signal, headers: { 'X-Daly-UA': userAgent } } : { signal });
  }
  return expoFetch(url, { headers: { 'User-Agent': userAgent }, signal });
}

class TimeoutError extends Error {}

/** Downloads a URL piece by piece, handing each chunk to onChunk. */
export async function streamUrl(url: string, opts: StreamOptions): Promise<void> {
  const ac = new AbortController();
  const outer = opts.signal;
  const onOuterAbort = () => ac.abort();
  if (outer) {
    if (outer.aborted) ac.abort();
    else outer.addEventListener('abort', onOuterAbort);
  }
  let timedOut: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const arm = (ms: number, why: string) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = why;
      ac.abort();
    }, ms);
  };
  const host = hostOf(url);
  try {
    arm(opts.connectTimeoutMs ?? 30000, `${host} didn’t respond (timed out). Check the server address and your internet.`);
    const res = await doFetch(url, opts.userAgent, ac.signal);
    if (!res.ok) throw new Error(httpMessage(res.status, host));
    const stall = opts.stallTimeoutMs ?? 60000;
    const stallMsg = `${host} stopped sending data (timed out).`;
    arm(stall, stallMsg);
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
      arm(stall, stallMsg);
      if (value && value.length) await opts.onChunk(value);
    }
  } catch (e) {
    if (timedOut) throw new TimeoutError(timedOut);
    if (outer?.aborted) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof TypeError || /network|fetch failed|resolve|connect|refused|unreachable|socket|ssl|certificate/i.test(msg)) {
      throw new Error(`Couldn’t reach ${host}. Check the server address and your internet connection. (${msg})`);
    }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
    outer?.removeEventListener('abort', onOuterAbort);
  }
}

function httpMessage(status: number, host: string): string {
  if (status === 401 || status === 403) return `${host} refused the request (HTTP ${status}). Check the login, or try another user agent in Settings › Advanced.`;
  if (status === 404) return `${host}: address not found (HTTP 404). Check the link or server address.`;
  if (status === 512 || status === 513 || status === 884) return `${host}: account problem (HTTP ${status}). The subscription may be expired or in use on too many devices.`;
  return `HTTP ${status} from ${host}`;
}

export async function fetchText(
  url: string,
  userAgent: string,
  signal?: AbortSignal,
  timeouts?: { connectTimeoutMs?: number; stallTimeoutMs?: number },
): Promise<string> {
  const parts: string[] = [];
  const pipe = textPipeline((s) => parts.push(s));
  await streamUrl(url, { userAgent, signal, onChunk: (c) => pipe.push(c), ...timeouts });
  pipe.end();
  return parts.join('');
}

export function hostOf(url: string): string {
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].replace(/^[^@]*@/, '') : url;
}

