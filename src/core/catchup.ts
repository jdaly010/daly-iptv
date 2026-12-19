import type { Channel, RawChannel, CatchupInfo } from '../types';

export interface XtreamContext {
  base: string; // http://host:port
  username: string;
  password: string;
  serverOffsetMs: number; // provider clock (local time) minus UTC
  archive: Record<string, number>; // stream id -> archive days
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Last path segment without extension: the Xtream stream id. */
export function xtreamStreamId(url: string): string {
  const path = url.split('?')[0];
  const last = path.substring(path.lastIndexOf('/') + 1);
  return last.replace(/\.[a-z0-9]+$/i, '');
}

export function catchupForRaw(rc: RawChannel, xt: XtreamContext | null): CatchupInfo | undefined {
  if (xt) {
    const days = xt.archive[xtreamStreamId(rc.url)];
    if (days && days > 0) return { mode: 'xc', days };
  }
  if (rc.catchup) {
    const mode = (['xc', 'default', 'append', 'shift', 'flussonic', 'fs'].includes(rc.catchup)
      ? rc.catchup
      : 'default') as string;
    if (mode === 'xc' && !xt) return undefined;
    return {
      mode: (mode === 'fs' ? 'flussonic' : mode) as CatchupInfo['mode'],
      days: rc.catchupDays ?? 7,
      source: rc.catchupSource,
    };
  }
  return undefined;
}

function fill(template: string, start: number, end: number, now: number): string {
  const s = Math.floor(start / 1000);
  const e = Math.floor(end / 1000);
  const n = Math.floor(now / 1000);
  const d = new Date(start);
  const parts: Record<string, string> = {
    Y: String(d.getUTCFullYear()),
    m: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    H: pad(d.getUTCHours()),
    M: pad(d.getUTCMinutes()),
    S: pad(d.getUTCSeconds()),
  };
  return template
    .replace(/\$?\{(utc|start|end|utcend|lutc|now|timestamp):([^}]+)\}/g, (_a, which: string, fmt: string) => {
      const base = new Date(which === 'end' || which === 'utcend' ? end : which === 'lutc' || which === 'now' || which === 'timestamp' ? now : start);
      return fmt.replace(/[YmdHMS]/g, (ch: string) => {
        switch (ch) {
          case 'Y': return String(base.getUTCFullYear());
          case 'm': return pad(base.getUTCMonth() + 1);
          case 'd': return pad(base.getUTCDate());
          case 'H': return pad(base.getUTCHours());
          case 'M': return pad(base.getUTCMinutes());
          default: return pad(base.getUTCSeconds());
        }
      });
    })
    .replace(/\$?\{(utc|start)\}/g, String(s))
    .replace(/\$?\{(utcend|end)\}/g, String(e))
    .replace(/\$?\{(lutc|now|timestamp)\}/g, String(n))
    .replace(/\$?\{duration\}/g, String(e - s))
    .replace(/\$?\{offset\}/g, String(n - s))
    .replace(/\$?\{([YmdHMS])\}/g, (_a, k: string) => parts[k]);
}

/**
 * Builds the provider's replay link for a past programme.
 * `offsetMs` starts playback that far into the programme (used for skipping).
 */
export function catchupUrl(
  ch: Channel,
  prog: { start: number; end: number },
  xt: XtreamContext | null,
  offsetMs = 0,
  now = Date.now(),
): string | null {
  const c = ch.catchup;
  if (!c) return null;
  const start = prog.start + offsetMs;
  const end = Math.min(prog.end, now);
  if (end <= start) return null;
  switch (c.mode) {
    case 'xc': {
      if (!xt) return null;
      const local = new Date(start + xt.serverOffsetMs);
      const ts = `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}:${pad(local.getUTCHours())}-${pad(local.getUTCMinutes())}`;
      const minutes = Math.max(1, Math.ceil((prog.end - start) / 60000));
      const id = xtreamStreamId(ch.url);
      return `${xt.base}/timeshift/${encodeURIComponent(xt.username)}/${encodeURIComponent(xt.password)}/${minutes}/${ts}/${id}.ts`;
    }
    case 'append':
      return ch.url + fill(c.source || '?utc={utc}&lutc={lutc}', start, prog.end, now);
    case 'shift':
      return `${ch.url}${ch.url.includes('?') ? '&' : '?'}utc=${Math.floor(start / 1000)}&lutc=${Math.floor(now / 1000)}`;
    case 'flussonic': {
      const s = Math.floor(start / 1000);
      const dur = Math.floor((prog.end - start) / 1000);
      const q = ch.url.indexOf('?');
      const path = q >= 0 ? ch.url.slice(0, q) : ch.url;
      const query = q >= 0 ? ch.url.slice(q) : '';
      const dir = path.substring(0, path.lastIndexOf('/') + 1);
      if (/\.m3u8$/i.test(path)) return `${dir}index-${s}-${dur}.m3u8${query}`;
      return `${dir}timeshift_abs-${s}.ts${query}`;
    }
    case 'default':
    default:
      return fill(c.source || ch.url, start, prog.end, now);
  }
}

/** True if this programme can be replayed right now. */
export function canReplay(ch: Channel, prog: { start: number; end: number }, now = Date.now()): boolean {
  if (!ch.catchup) return false;
  if (prog.start >= now) return false;
  return prog.start >= now - ch.catchup.days * 86400000;
}
