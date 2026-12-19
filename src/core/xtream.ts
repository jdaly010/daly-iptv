import { fetchText } from './stream';
import type { XtreamContext } from './catchup';
import type { PlaylistSource } from '../types';

export function xtreamBase(server: string): string {
  const s = server.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
}

const enc = (s: string) => encodeURIComponent(s.trim());

export function playlistUrl(p: PlaylistSource): string {
  if (p.type === 'xtream') {
    return `${xtreamBase(p.server)}/get.php?username=${enc(p.username)}&password=${enc(p.password)}&type=m3u_plus&output=ts`;
  }
  return p.url.trim();
}

export function guideUrlFor(p: PlaylistSource): string {
  if (p.epgUrl.trim()) return p.epgUrl.trim();
  if (p.type === 'xtream') {
    return `${xtreamBase(p.server)}/xmltv.php?username=${enc(p.username)}&password=${enc(p.password)}`;
  }
  return '';
}

/**
 * Asks an Xtream Codes server which channels have catch-up (archive) and
 * what its clock is set to, which replay links need.
 */
export async function loadXtreamContext(p: PlaylistSource, userAgent: string): Promise<XtreamContext> {
  const base = xtreamBase(p.server);
  const auth = `username=${enc(p.username)}&password=${enc(p.password)}`;
  let serverOffsetMs = 0;
  try {
    const info = JSON.parse(await fetchText(`${base}/player_api.php?${auth}`, userAgent));
    const si = info?.server_info;
    if (si?.time_now && si?.timestamp_now) {
      const local = Date.parse(String(si.time_now).replace(' ', 'T') + 'Z');
      if (!Number.isNaN(local)) {
        // round to the nearest 15 minutes: time zones are whole quarter hours
        const raw = local - Number(si.timestamp_now) * 1000;
        serverOffsetMs = Math.round(raw / 900000) * 900000;
      }
    }
  } catch {
    // older panels: assume UTC
  }
  const archive: Record<string, number> = {};
  try {
    const streams = JSON.parse(await fetchText(`${base}/player_api.php?${auth}&action=get_live_streams`, userAgent));
    if (Array.isArray(streams)) {
      for (const s of streams) {
        if (Number(s?.tv_archive) === 1) {
          archive[String(s.stream_id)] = Number(s.tv_archive_duration) || 3;
        }
      }
    }
  } catch {
    // no catch-up info available
  }
  return { base, username: p.username.trim(), password: p.password.trim(), serverOffsetMs, archive };
}
